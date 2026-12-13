/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep the isolated QA server from sharing or overwriting the normal .next build output.
  distDir: process.env.RACEDECK_QA_MODE === '1' ? '.next-qa' : '.next',
};

export default nextConfig;
