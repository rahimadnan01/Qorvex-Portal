import react from "@vitejs/plugin-react";
export default {
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          forms: ["zod", "react-hook-form", "@hookform/resolvers/zod"],
        },
      },
    },
  },
  server: { strictPort: true, proxy: { "/api": "http://127.0.0.1:5000" } },
};
