/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // cal v2 lists public/photos at runtime, so ship the folder with the function
  outputFileTracingIncludes: {
    "/api/cal-v2": ["./public/photos/**/*"],
  },
};

module.exports = nextConfig;
