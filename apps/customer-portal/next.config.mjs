/** @type {import('next').NextConfig} */
const rawBasePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');

const nextConfig = {
  reactStrictMode: true,
  ...(rawBasePath ? { basePath: rawBasePath } : {}),
  transpilePackages: ['@hatlock/shared']
};

export default nextConfig;
