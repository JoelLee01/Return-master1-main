/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Marketplace API routes need a server runtime (credentials stay off the browser).
  // Static export cannot host /api routes. Production deploy target is Vercel.
  trailingSlash: true,
  images: {
    unoptimized: true
  },
};

module.exports = nextConfig;
