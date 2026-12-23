import { Logger } from "@nestjs/common";
import { PrismaService } from "../../prisma.service";
import { RedisService } from "../../redis.service";
import { BudgetsService } from "../budgets/budgets.service";
import { EmailService } from "./email.service";
import { NotificationSchedulerService } from "./notification-scheduler.service";
import { PushNotificationService } from "./push-notification.service";
import { SmartNotificationService } from "./smart-notification.service";

describe("Scheduled budget alerts", () => {
  const user = { id: "user-1", email: "user@example.com", name: null };
  let scheduler: NotificationSchedulerService;
  let sendToUser: jest.Mock;
  let sendBudgetAlert: jest.Mock;
  let getBudgetStatus: jest.Mock;
  let findUsers: jest.Mock;
  let findPreferences: jest.Mock;
  let setIfAbsentUntil: jest.Mock;
  let deleteIfValueMatches: jest.Mock;

  const budget = (spent: number) => ({
    id: "budget-1",
    categoryLabel: "Market",
    period: "weekly",
    spent,
    limitAmount: 100,
    isOverBudget: spent > 100,
    remaining: Math.max(0, 100 - spent),
  });

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 27, 12));
    jest.spyOn(Logger.prototype, "log").mockImplementation();
    jest.spyOn(Logger.prototype, "warn").mockImplementation();

    findUsers = jest.fn().mockResolvedValue([user]);
    findPreferences = jest.fn();
    const prisma = {
      user: { findMany: findUsers, findUnique: jest.fn().mockResolvedValue(user) },
      userPreference: { findUnique: findPreferences },
    } as unknown as PrismaService;
    getBudgetStatus = jest.fn().mockResolvedValue([budget(110)]);
    const smartNotifications = new SmartNotificationService(
      prisma,
      { getBudgetStatus } as unknown as BudgetsService,
    );
    sendToUser = jest.fn().mockResolvedValue(1);
    sendBudgetAlert = jest.fn().mockResolvedValue(true);
    const reservations = new Map<string, { claim: string; expiresAt: Date }>();
    setIfAbsentUntil = jest.fn(async (key: string, claim: string, expiresAt: Date) => {
      const existing = reservations.get(key);
      if (existing && existing.expiresAt.getTime() > Date.now()) return false;
      reservations.set(key, { claim, expiresAt });
      return true;
    });
    deleteIfValueMatches = jest.fn(async (key: string, claim: string) => {
      if (reservations.get(key)?.claim === claim) reservations.delete(key);
    });
    scheduler = new NotificationSchedulerService(
      prisma,
      { sendBudgetAlert } as unknown as EmailService,
      { sendToUser } as unknown as PushNotificationService,
      smartNotifications,
      { setIfAbsentUntil, deleteIfValueMatches } as unknown as RedisService,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("queries only eligible users, including those without a preferences row", async () => {
    findUsers.mockResolvedValueOnce([]);
    await scheduler.checkBudgetAlerts();

    expect(findUsers).toHaveBeenCalledWith(expect.objectContaining({
      where: { OR: [
        { preferences: { is: null } },
        { preferences: { is: { budgetAlerts: true } } },
      ] },
    }));
    expect(getBudgetStatus).not.toHaveBeenCalled();
    expect(sendToUser).not.toHaveBeenCalled();
    expect(sendBudgetAlert).not.toHaveBeenCalled();
  });

  it("honors stored opt-outs for manually triggered deliveries", async () => {
    findPreferences.mockResolvedValueOnce({
      unusualSpendingAlerts: false, billReminders: false, budgetAlerts: false,
    });

    await expect(scheduler.triggerAllChecks(user.id)).resolves.toEqual({
      anomalies: 0, bills: 0, budgets: 0,
    });
    expect(getBudgetStatus).not.toHaveBeenCalled();
    expect(sendToUser).not.toHaveBeenCalled();
  });

  it("claims deliveries once even when scheduled checks overlap", async () => {
    await Promise.all([scheduler.checkBudgetAlerts(), scheduler.checkBudgetAlerts()]);
    await scheduler.checkBudgetAlerts();

    expect(sendToUser).toHaveBeenCalledTimes(1);
    expect(sendBudgetAlert).toHaveBeenCalledTimes(1);
    expect(setIfAbsentUntil).toHaveBeenCalledWith(
      expect.stringContaining("budget_exceeded_budget-1:weekly:"),
      expect.any(String),
      new Date(2026, 11, 28),
    );
  });

  it("sends a new alert on escalation and after the weekly rollover", async () => {
    getBudgetStatus.mockResolvedValueOnce([budget(95)]);
    await scheduler.checkBudgetAlerts();
    expect(sendToUser).toHaveBeenCalledWith(user.id, expect.objectContaining({
      tag: "budget_warning_budget-1",
    }));
    expect(sendBudgetAlert).not.toHaveBeenCalled();

    await scheduler.checkBudgetAlerts();
    expect(sendToUser).toHaveBeenCalledTimes(2);
    expect(sendBudgetAlert).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date(2026, 11, 28, 12));
    await scheduler.checkBudgetAlerts();
    expect(sendToUser).toHaveBeenCalledTimes(3);
    expect(sendBudgetAlert).toHaveBeenCalledTimes(2);
  });

  it.each(["push", "email"])("retries a failed %s delivery independently", async (channel) => {
    if (channel === "push") sendToUser.mockResolvedValueOnce(0);
    else sendBudgetAlert.mockResolvedValueOnce(false);

    await scheduler.checkBudgetAlerts();
    await scheduler.checkBudgetAlerts();

    expect(deleteIfValueMatches).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`:${channel}$`)),
      expect.any(String),
    );
    expect(sendToUser).toHaveBeenCalledTimes(channel === "push" ? 2 : 1);
    expect(sendBudgetAlert).toHaveBeenCalledTimes(channel === "email" ? 2 : 1);
  });

  it("skips delivery when Redis cannot record a claim", async () => {
    setIfAbsentUntil.mockRejectedValue(new Error("Redis unavailable"));
    await scheduler.checkBudgetAlerts();

    expect(sendToUser).not.toHaveBeenCalled();
    expect(sendBudgetAlert).not.toHaveBeenCalled();
  });
});
