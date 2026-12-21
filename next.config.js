/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Marketplace credentials and seller API calls run in the local agent on the company PC.
  // The web UI is still deployed on Vercel.
  trailingSlash: true,
  images: {
    unoptimized: true
  },
};

module.exports = nextConfig;
