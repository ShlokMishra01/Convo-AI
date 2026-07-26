/** @type {import('next').NextConfig} */
const nextConfig = {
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