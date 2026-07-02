/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.makerworld.com' },
      { protocol: 'https', hostname: 'makerworld-bbl.oss-us-west-1.aliyuncs.com' },
      { protocol: 'https', hostname: '**.aliyuncs.com' },
      { protocol: 'https', hostname: '**.bambulab.com' },
      { protocol: 'https', hostname: '**.bambu-lab.com' },
    ],
    unoptimized: true,
  },
  experimental: {
    serverActions: { allowedOrigins: ['localhost:3000'] },
  },
};

export default nextConfig;
