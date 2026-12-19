module.exports = [
  { ignores: ["client/dist/**"] },
  {
    files: ["**/*.{jsx,js}"],
    plugins: { react: require("eslint-plugin-react") },
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: {
      "react/jsx-uses-vars": "error",
      "react/jsx-uses-react": "error",
      "no-unused-vars": ["error", { args: "none" }],
      "no-unreachable": "error",
      "no-dupe-keys": "error",
      "no-constant-condition": "error",
      "no-undef": "off",
    },
  },
];
