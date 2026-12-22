import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:selta_cleaning/core/models/employee_summary.dart';
import 'package:selta_cleaning/core/models/order.dart';
import 'package:selta_cleaning/core/services/auth_service.dart';
import 'package:selta_cleaning/core/services/bonus_service.dart';
import 'package:selta_cleaning/core/services/employee_repository.dart';
import 'package:selta_cleaning/core/services/orders_repository.dart';
import 'package:selta_cleaning/core/sync/action_queue.dart';
import 'package:selta_cleaning/core/sync/overlay.dart';
import 'package:selta_cleaning/core/sync/pending_action.dart';
import 'package:selta_cleaning/features/delivery/delivery_payment_sheet.dart';

/// Serverga yuboriladigan amallarni yig'ib turadi.
class _CaptureQueue extends ActionQueue {
  final List<PendingAction> sent;
  _CaptureQueue(this.sent);

  @override
  List<PendingAction> build() => const [];

  @override
  void enqueue(PendingAction action) => sent.add(action);
}

class _NoBonus implements BonusService {
  @override
  Future<CustomerBonus> fetch(String phone) async =>
      const CustomerBonus(balance: 0, earnedTotal: 0, spentTotal: 0, percent: 1);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Order onsite({num total = 0, num prepaid = 0}) => Order(
      id: 's1',
      orderNumber: 1438,
      customerName: 'Aziz Karimov',
      phone: '+998901234567',
      location: 'Yunusobod',
      serviceType: 'onsite',
      status: 'in_progress',
      createdBy: 'e',
      createdAt: DateTime(2026, 12, 1),
      totalPrice: total,
      prepaidAmount: prepaid,
      assignedTeam: const ['me'],
    );

Future<List<PendingAction>> _open(WidgetTester tester, Order order, {double width = 360, double scale = 1}) async {
  tester.view.physicalSize = Size(width * 3, 1600 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final sent = <PendingAction>[];
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        bonusServiceProvider.overrideWithValue(_NoBonus()),
        employeeClaimsProvider
            .overrideWith((ref) async => EmployeeClaims(employeeId: 'me', role: 'delivery', department: 'delivery')),
        currentEmployeeProvider.overrideWith((ref) => Stream.value({'fullName': 'Ali'})),
        actionQueueProvider.overrideWith(() => _CaptureQueue(sent)),
        baseOrdersProvider.overrideWith((ref) => AsyncData([order])),
      ],
      child: MaterialApp(
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        home: Scaffold(
          body: Builder(
            builder: (context) =>
                TextButton(onPressed: () => openOnsiteFinishSheet(context, order: order), child: const Text('ochish')),
          ),
        ),
      ),
    ),
  );
  await tester.tap(find.text('ochish'));
  await tester.pumpAndSettle();
  return sent;
}

Future<void> _finish(WidgetTester tester) async {
  await tester.ensureVisible(find.text('Yakunlash'));
  await tester.tap(find.text('Yakunlash'));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets("narx ham, summa ham yo'q — bo'sh va 0 so'm bilan yakunlanmaydi", (tester) async {
    final sent = await _open(tester, onsite());
    expect(find.textContaining("narxli mahsulot yo'q"), findsOneWidget);
    expect(find.text("To'liq summani kiritish"), findsNothing);

    await _finish(tester);
    expect(find.text('Mijozdan olingan summani kiriting'), findsOneWidget);
    expect(sent, isEmpty);

    await tester.enterText(find.byType(TextField).first, '0');
    await tester.pumpAndSettle();
    await _finish(tester);
    expect(find.textContaining("0 so'm bilan yakunlab bo'lmaydi"), findsOneWidget);
    expect(sent, isEmpty);

    await tester.enterText(find.byType(TextField).first, '1275000');
    await tester.pumpAndSettle();
    await tester.tap(find.text('Karta'));
    await tester.pumpAndSettle();
    await _finish(tester);
    final a = sent.single;
    expect(a.path, '/changeOrderStatus');
    expect(a.body['toStatus'], 'done');
    expect([a.body['collectedAmount'], a.body['cashAmount'], a.body['cardAmount']], [1275000, 0, 1275000]);
    expect(a.body.containsKey('kind'), isFalse);
    expect(find.text('Yakunlash'), findsNothing, reason: 'oyna yopildi');
  });

  testWidgets("kam summa — sababi tanlanmaguncha yuborilmaydi", (tester) async {
    final sent = await _open(tester, onsite(total: 500000));
    await tester.enterText(find.byType(TextField).first, '300000');
    await tester.pumpAndSettle();
    expect(find.text("Qisman to'landi"), findsNothing, reason: 'joyida yuvishda faqat qarz yoki chegirma');
    await _finish(tester);
    expect(find.text('Summa kam — sababini tanlang'), findsOneWidget);
    expect(sent, isEmpty);

    await tester.tap(find.text('Qarz qilish'));
    await tester.pumpAndSettle();
    await _finish(tester);
    expect(sent.single.body['kind'], 'debt');

    // Javob kelguncha ham ekranda (va chekda) qarz ko'rinadi.
    final after = applyToOrders([onsite(total: 500000)], sent).single;
    expect(after.status, 'done');
    expect([after.paidTotal, after.debtTotal, after.discountTotal], [300000, 200000, 0]);
  });

  testWidgets("oldindan to'lov hammasini yopgan bo'lsa bo'sh maydon 0 degani", (tester) async {
    final sent = await _open(tester, onsite(total: 300000, prepaid: 300000));
    await _finish(tester);
    expect(sent.single.body['collectedAmount'], 0);
    expect(applyToOrders([onsite(total: 300000, prepaid: 300000)], sent).single.prepaidUsed, 300000);
  });

  testWidgets('kichik ekran va katta shriftda toshmaydi', (tester) async {
    for (final total in <num>[0, 123456789]) {
      await _open(tester, onsite(total: total), width: 320, scale: 1.3);
      expect(tester.takeException(), isNull);
      await tester.enterText(find.byType(TextField).first, '1000');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Aralash'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
    }
  });
}
