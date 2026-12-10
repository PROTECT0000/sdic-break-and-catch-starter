'use strict';

// The admin token is a secret: it is never written in the code. It comes from the environment
// (in production: the ADMIN_TOKEN GitHub Secret, passed to the container by scripts/deploy.sh).
// createApp() refuses to start when it is missing.
module.exports = {
  port: Number(process.env.PORT) || 3000,
  adminToken: process.env.ADMIN_TOKEN,
};
