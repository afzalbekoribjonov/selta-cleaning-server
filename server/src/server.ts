import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth";
import { employeeAdminRouter } from "./routes/employeeAdmin";
import { ordersRouter } from "./routes/orders";
import { bootstrapRouter } from "./routes/bootstrap";
import { payrollRouter } from "./routes/payroll";
import { productsRouter } from "./routes/products";
import { expensesRouter } from "./routes/expenses";
import { tasksRouter } from "./routes/tasks";
import { orderSourcesRouter } from "./routes/orderSources";
import { attendanceRouter } from "./routes/attendance";
import { statsRouter } from "./routes/stats";
import { dailyReportRouter } from "./routes/dailyReport";
import { employeeActivityRouter } from "./routes/employeeActivity";
import { paymentsRouter } from "./routes/payments";
import { tariffsRouter } from "./routes/tariffs";
import { warehouseRouter } from "./routes/warehouse";
import { supervisorRouter } from "./routes/supervisor";
import { commentsRouter } from "./routes/comments";
import { bonusRouter } from "./routes/bonus";
import { receiptRouter } from "./routes/receipt";
import { photosRouter } from "./routes/photos";
import { startTelegramBot, telegramRouter } from "./routes/telegram";
import { workRouter } from "./routes/work";
import { staffRouter } from "./routes/staff";
import { hrBotRouter, startHrBot } from "./routes/hrbot";
import { salesRouter } from "./routes/sales";
import { profileRouter } from "./routes/profile";
import { overviewRouter } from "./routes/overview";

const app = express();

app.use(cors());
app.use(express.json());

// Render sog'ligini tekshirish uchun, va bepul reja "uxlab qolishi"ni
// oldini olish uchun tashqi keep-alive xizmati (masalan UptimeRobot) har
// ~10 daqiqada shu manzilga so'rov yuboradi. GET va HEAD ikkalasi ham
// aniq belgilangan — UptimeRobot standart holatda HEAD so'rov yuboradi.
app.get("/health", (_req, res) => res.status(200).json({ ok: true }));
app.head("/health", (_req, res) => res.status(200).end());

app.use("/", authRouter);
app.use("/", tariffsRouter);
app.use("/", warehouseRouter);
app.use("/", commentsRouter);
app.use("/", bonusRouter);
app.use("/", receiptRouter);
app.use("/", photosRouter);
app.use("/", employeeAdminRouter);
app.use("/", ordersRouter);
app.use("/", bootstrapRouter);
app.use("/", payrollRouter);
app.use("/", productsRouter);
app.use("/", expensesRouter);
app.use("/", tasksRouter);
app.use("/", orderSourcesRouter);
app.use("/", attendanceRouter);
app.use("/", statsRouter);
app.use("/", dailyReportRouter);
app.use("/", employeeActivityRouter);
app.use("/", paymentsRouter);
app.use("/", supervisorRouter);
app.use("/", telegramRouter);
app.use("/", workRouter);
app.use("/", staffRouter);
app.use("/", hrBotRouter);
app.use("/", salesRouter);
app.use("/", profileRouter);
app.use("/", overviewRouter);

const port = process.env.PORT ? Number(process.env.PORT) : 8080;
app.listen(port, () => {
  console.log(`Selta Cleaning server ${port} portda ishga tushdi`);
  startTelegramBot();
  startHrBot();
});
