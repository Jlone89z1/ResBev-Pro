module.exports = {
  content: ['./index.html','./src/**/*.{jsx,js}'],
  corePlugins: {preflight:false},
  theme: {
    extend: {
      colors: {
        'rb-primary':'var(--rb-accent)',
        'rb-primary-dark':'var(--rb-accent-strong)',
        'rb-surface':'var(--rb-paper)',
        'rb-success':'var(--rb-success)',
        'rb-danger':'var(--rb-danger)',
      },
      borderRadius: {rb:'var(--rb-radius)'},
      boxShadow: {rb:'var(--rb-shadow)'},
      width: {sidebar:'var(--rb-sidebar-width)'},
      fontFamily: {sans:['Plus Jakarta Sans','system-ui','sans-serif']},
    },
  },
}
