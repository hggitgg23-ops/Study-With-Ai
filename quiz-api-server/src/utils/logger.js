const { createLogger, format, transports } = require('winston');
const { combine, timestamp, colorize, printf, errors } = format;

const logFormat = printf(({ level, message, timestamp: ts, stack }) => {
  return `${ts} [${level}]: ${stack || message}`;
});

const logger = createLogger({
  level     : process.env.LOG_LEVEL || 'info',
  format    : combine(
    errors({ stack: true }),
    timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    colorize(),
    logFormat,
  ),
  transports: [
    new transports.Console(),
    new transports.File({ filename: 'logs/error.log',  level: 'error', silent: process.env.NODE_ENV === 'test' }),
    new transports.File({ filename: 'logs/combined.log', silent: process.env.NODE_ENV === 'test' }),
  ],
});

// Create logs dir silently
const fs   = require('fs');
const path = require('path');
const logsDir = path.join(process.cwd(), 'logs');
if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });

module.exports = logger;
