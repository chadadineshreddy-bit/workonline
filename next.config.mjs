/** @type {import('next').NextConfig} */
const isCapacitorExport = process.env.CAPACITOR_EXPORT === "true";

const nextConfig = {
  reactStrictMode: true,
  ...(isCapacitorExport
    ? {
        output: "export",
        trailingSlash: true,
        images: {
          unoptimized: true,
        },
      }
    : {}),
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      canvas: false,
      encoding: false,
    };
    return config;
  },
};

export default nextConfig;
