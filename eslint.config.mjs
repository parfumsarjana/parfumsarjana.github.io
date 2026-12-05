import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**',
      'shop/**',
      'node_modules/**',
      'absensi/**',
      'jejakdana/**',
      'pos-kasir/**',
      'assets/**',
      'server.ts',
      'vite.config.ts',
      'firestore.rules.test.ts',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
