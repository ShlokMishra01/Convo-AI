/** @type {import('next').NextConfig} */
const nextConfig = {
  // Allow self-hosters and restricted Windows environments to build into an
  // isolated directory without clearing a locked or read-only .next cache.
  distDir: process.env.NEXT_BUILD_DIR || ".next",
  images: {
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '3500',
        pathname: '/assets/**',
      },
      {
        protocol: 'https',
        hostname: 'agency-backend.bolcho.ai',
        pathname: '/assets/**',
      },
      {
        protocol: 'https',
        hostname: '*.mailchimp.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'mcusercontent.com',
        pathname: '/**',
      },
    ],
    unoptimized: false,
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      '@': `${__dirname}/src`,
    };
    return config;
  },
};

module.exports = nextConfig;
