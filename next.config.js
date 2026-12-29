/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Zigzag API routes need a server runtime so HMAC signing stays off the browser.
  // Static export cannot host /api routes.
  trailingSlash: true,
  images: {
    unoptimized: true
  },
};

module.exports = nextConfig;
