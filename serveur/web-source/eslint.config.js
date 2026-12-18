import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  { files: ['*.config.js'], languageOptions: { globals: globals.node } },
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    // Les contextes exportent leur fournisseur et leur crochet ensemble
    rules: { 'react-refresh/only-export-components': ['error', { allowExportNames: ['useAuth', 'useSuivi'] }] },
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  // Design system 2.0 : couleurs et tailles de texte passent par les jetons de src/index.css
  {
    files: ['src/**/*.{js,jsx}'],
    rules: {
      'no-restricted-syntax': ['error',
        ...['Literal[value=', 'TemplateElement[value.raw='].flatMap(n => [
          { selector: `${n}/#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?\\b/]`, message: 'Couleur en dur : utiliser un jeton de src/index.css (classe Tailwind, ou cv() de src/lib/charte.js).' },
          { selector: `${n}/text-\\[[0-9.]+px\\]/]`, message: 'Taille en dur : utiliser text-legende, text-aide, text-corps, text-titre-carte, text-titre-page ou text-chiffre.' },
        ]),
      ],
    },
  },
])
