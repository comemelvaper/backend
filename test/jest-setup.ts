// Mock ESM modules that cause SyntaxError in Jest
jest.mock('otplib', () => ({
  generateSecret: jest.fn(() => 'fake-secret'),
  generateURI: jest.fn(() => 'otpauth://totp/marta?secret=fake-secret'),
  verifySync: jest.fn(() => true),
}));

jest.mock('qrcode', () => ({
  toDataURL: jest.fn().mockResolvedValue('data:image/png;base64,fake-qr'),
}));
