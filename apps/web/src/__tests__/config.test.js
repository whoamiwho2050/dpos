import { API_BASE_URL, WS_URL, SERVER_URL, APP_NAME } from '../config';

describe('Config', () => {
  test('exports API_BASE_URL', () => {
    expect(API_BASE_URL).toBeDefined();
    expect(typeof API_BASE_URL).toBe('string');
  });

  test('exports WS_URL', () => {
    expect(WS_URL).toBeDefined();
    expect(typeof WS_URL).toBe('string');
  });

  test('exports SERVER_URL', () => {
    expect(SERVER_URL).toBeDefined();
    expect(typeof SERVER_URL).toBe('string');
  });

  test('exports APP_NAME', () => {
    expect(APP_NAME).toBeDefined();
    expect(APP_NAME).toBe('tkawa POS');
  });

  test('API_BASE_URL includes /api path', () => {
    expect(API_BASE_URL).toMatch(/\/api$/);
  });

  test('WS_URL does not include /api path', () => {
    expect(WS_URL).not.toMatch(/\/api$/);
  });
});
