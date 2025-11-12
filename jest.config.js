/** @type {import('jest').Config} */
module.exports = {
  roots: ["<rootDir>/services", "<rootDir>/packages"],
  transform: {
    "^.+\\.tsx?$": ["ts-jest", { tsconfig: "<rootDir>/tsconfig.base.json" }]
  },
  testEnvironment: "node",
  moduleNameMapper: {
    "^@odds-streamer/shared$": "<rootDir>/packages/shared/src"
  }
};

