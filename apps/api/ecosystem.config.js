const pm2Instances =
  process.env.PM2_INSTANCES === 'max'
    ? 'max'
    : Math.max(1, parseInt(process.env.PM2_INSTANCES || '1', 10) || 1);

module.exports = {
  apps: [
    {
      name: 'tkawa-pos',
      script: 'server/index.js',
      // Use PM2_INSTANCES=max (or N>1) only when REDIS_URL is set (Socket.IO + rate limits). Default 1.
      instances: pm2Instances,
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env: {
        NODE_ENV: 'development',
        PORT: 5001,
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: 5001,
      },
      error_file: './logs/error.log',
      out_file: './logs/output.log',
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    },
  ],
};
