import { ExecutionContext, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';

describe('PDF confirmation routes', () => {
  let app: INestApplication;
  const uploads = {
    previewPdf: jest.fn().mockResolvedValue({ success: true, fileHash: 'statement-hash' }),
    confirmPdfUpload: jest.fn().mockResolvedValue({ success: true, totalSaved: 1 }),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [UploadsController],
      providers: [{ provide: UploadsService, useValue: uploads }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const request = context.switchToHttp().getRequest<{ user?: { id: string } }>();
          request.user = { id: 'test-user' };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('advertises the atomic mode on the preview', async () => {
    const response = await request(app.getHttpServer())
      .post('/uploads/pdf/preview')
      .attach('file', Buffer.from('%PDF-1.4'), 'test.pdf')
      .expect(200);

    expect(response.body).toEqual({
      success: true, fileHash: 'statement-hash', confirmationMode: 'atomic-v1',
    });
    expect(uploads.previewPdf).toHaveBeenCalledWith('test-user', expect.objectContaining({ originalname: 'test.pdf' }));
  });

  it.each(['/uploads/pdf/confirm', '/uploads/pdf/confirm/atomic'])(
    'uses the same service and user on %s',
    async (path) => {
      const payload = { filename: 'test.pdf', fileHash: 'statement-hash', transactions: [{ id: 'row-1' }] };
      await request(app.getHttpServer()).post(path).send(payload)
        .expect(200, { success: true, totalSaved: 1 });

      expect(uploads.confirmPdfUpload).toHaveBeenCalledWith('test-user', payload);
    },
  );
});
