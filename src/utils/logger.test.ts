import { Logger } from './logger';

describe('Logger', () => {
  let logger: Logger;
  let consoleSpy: jest.SpyInstance;

  beforeEach(() => {
    logger = new Logger('TestContext');
    consoleSpy = jest.spyOn(console, 'log').mockImplementation();
  });

  afterEach(() => {
    consoleSpy.mockRestore();
  });

  describe('info', () => {
    it('should log info messages with correct format', () => {
      const message = 'Test info message';
      
      logger.info(message);
      
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringMatching(/\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\] \[INFO\] \[TestContext\] Test info message/)
      );
    });

    it('should log info messages with additional arguments', () => {
      const message = 'Test info message';
      const additionalData = { key: 'value' };
      
      logger.info(message, additionalData);
      
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringMatching(/\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\] \[INFO\] \[TestContext\] Test info message/),
        additionalData
      );
    });
  });

  describe('warn', () => {
    it('should log warning messages with correct format', () => {
      const message = 'Test warning message';
      
      logger.warn(message);
      
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringMatching(/\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\] \[WARN\] \[TestContext\] Test warning message/)
      );
    });
  });

  describe('error', () => {
    it('should log error messages with correct format', () => {
      const message = 'Test error message';
      
      logger.error(message);
      
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringMatching(/\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\] \[ERROR\] \[TestContext\] Test error message/)
      );
    });
  });

  describe('debug', () => {
    it('should log debug messages in development environment', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      
      const message = 'Test debug message';
      
      logger.debug(message);
      
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringMatching(/\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\] \[DEBUG\] \[TestContext\] Test debug message/)
      );
      
      process.env.NODE_ENV = originalEnv;
    });

    it('should not log debug messages in production environment', () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      
      const message = 'Test debug message';
      
      logger.debug(message);
      
      expect(consoleSpy).not.toHaveBeenCalled();
      
      process.env.NODE_ENV = originalEnv;
    });
  });
});