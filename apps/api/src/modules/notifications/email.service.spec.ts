import { EmailService } from "./email.service";

describe("EmailService budget alerts", () => {
  it("uses the period-aware overage message and escapes category text in HTML", async () => {
    const service = new EmailService();
    const sendEmail = jest.spyOn(service, "sendEmail").mockResolvedValue(true);
    const message = '"<Market>" kategorisinde haftalık bütçeyi ₺35.00 aştınız!';

    await expect(service.sendBudgetAlert("test@example.com", "Bütçe Aşıldı!", message)).resolves.toBe(true);

    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      text: message,
      html: expect.stringContaining("&quot;&lt;Market&gt;&quot; kategorisinde haftalık bütçeyi ₺35.00"),
    }));
  });
});
