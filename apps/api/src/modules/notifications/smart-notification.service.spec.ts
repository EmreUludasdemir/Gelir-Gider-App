import { ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PrismaService } from "../../prisma.service";
import { BudgetsService } from "../budgets/budgets.service";
import { UpdateSmartNotificationPreferencesDto } from "./dto/notification.dto";
import { SmartNotificationService } from "./smart-notification.service";

describe("SmartNotificationService budget alerts", () => {
  let service: SmartNotificationService;
  const getBudgetStatus = jest.fn();

  beforeEach(async () => {
    getBudgetStatus.mockReset();
    const module = await Test.createTestingModule({
      providers: [
        SmartNotificationService,
        { provide: PrismaService, useValue: {} },
        { provide: BudgetsService, useValue: { getBudgetStatus } },
      ],
    }).compile();

    service = module.get(SmartNotificationService);
  });

  it("uses period spending and classifies a fully used limit as a warning", async () => {
    getBudgetStatus.mockResolvedValue([
      { id: "weekly", period: "weekly", spent: 20, limitAmount: 100, remaining: 80, isOverBudget: false },
      { id: "monthly", categoryLabel: "Ev", period: "monthly", spent: 100, limitAmount: 100, remaining: 0, isOverBudget: false },
      { id: "yearly", categoryLabel: "Ulaşım", period: "yearly", spent: 125, limitAmount: 100, remaining: 0, isOverBudget: true },
      { id: "weekly-info", categoryLabel: "Market", period: "weekly", spent: 75, limitAmount: 100, remaining: 25, isOverBudget: false },
    ]);

    const alerts = await service.getBudgetAlerts("user-1");

    expect(getBudgetStatus).toHaveBeenCalledWith("user-1", { now: expect.any(Date), fresh: true });
    expect(alerts).toEqual([
      expect.objectContaining({ id: "budget_warning_monthly", priority: "high", message: expect.stringContaining("aylık bütçenin %100") }),
      expect.objectContaining({
        id: "budget_exceeded_yearly",
        priority: "urgent",
        message: expect.stringContaining("yıllık bütçeyi ₺25.00"),
        data: { budgetId: "yearly", spent: 125, limit: 100 },
        actionUrl: "/budgets",
      }),
      expect.objectContaining({ id: "budget_info_weekly-info", priority: "medium", message: expect.stringContaining("haftalık bütçenin %75") }),
    ]);
  });

  it("shows zero-limit overages in currency and skips idle zero-limit budgets", async () => {
    getBudgetStatus.mockResolvedValue([
      { id: "empty", period: "weekly", spent: 0, limitAmount: 0, isOverBudget: false },
      { id: "spent", categoryLabel: "Kahve", period: "weekly", spent: 35, limitAmount: 0, isOverBudget: true },
    ]);

    const alerts = await service.getBudgetAlerts("user-1");

    expect(alerts).toEqual([
      expect.objectContaining({ id: "budget_exceeded_spent", message: expect.stringContaining("haftalık bütçeyi ₺35.00") }),
    ]);
  });
});

describe("Smart notification preferences", () => {
  const defaults = {
    unusualSpendingAlerts: true, billReminders: true, budgetAlerts: true,
    weeklyDigest: true, monthlyDigest: true,
  };

  it("retains defaults for accounts without a preferences row", async () => {
    const findUnique = jest.fn().mockResolvedValue(null);
    const prisma = { userPreference: { findUnique } } as unknown as PrismaService;
    const service = new SmartNotificationService(prisma, {} as BudgetsService);

    await expect(service.getPreferences("user-1")).resolves.toEqual({
      userId: "user-1", ...defaults,
    });
    expect(findUnique).toHaveBeenCalledWith({ where: { userId: "user-1" }, select: defaults });
  });

  it("writes only the submitted settings and reads them from a fresh service instance", async () => {
    let row = { ...defaults, billReminders: false };
    const upsert = jest.fn(async ({ update }: { update: Partial<typeof defaults> }) => {
      row = { ...row, ...update };
    });
    const findUnique = jest.fn(async () => row);
    const prisma = { userPreference: { findUnique, upsert } } as unknown as PrismaService;
    const writer = new SmartNotificationService(prisma, {} as BudgetsService);

    await expect(writer.setPreferences("user-1", { budgetAlerts: false })).resolves.toEqual({
      success: true,
    });
    expect(upsert).toHaveBeenCalledWith({
      where: { userId: "user-1" },
      update: { budgetAlerts: false },
      create: { userId: "user-1", budgetAlerts: false },
      select: { id: true },
    });

    const reader = new SmartNotificationService(prisma, {} as BudgetsService);
    await expect(reader.getPreferences("user-1")).resolves.toEqual({
      userId: "user-1", ...defaults, billReminders: false, budgetAlerts: false,
    });
  });

  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
  });
  const validate = (body: Record<string, unknown>) =>
    pipe.transform(body, { type: "body", metatype: UpdateSmartNotificationPreferencesDto });

  it("accepts a partial update with a literal false", async () => {
    await expect(validate({ budgetAlerts: false })).resolves.toEqual({ budgetAlerts: false });
  });

  it.each([{ budgetAlerts: "false" }, { budgetAlerts: null }, { userId: "another-user" }])(
    "rejects invalid values and unrecognized fields (%j)",
    async (body) => {
      await expect(validate(body)).rejects.toMatchObject({ status: 400 });
    },
  );
});
