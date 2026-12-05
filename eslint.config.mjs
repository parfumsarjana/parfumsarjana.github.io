import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'shop/**',
      'node_modules/**',
      'absensi/**',
      'jejakdana/**',
      'pos-kasir/**',
      'assets/**',
      'public/**',
      'server.ts',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
