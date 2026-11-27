import { defineConfig } from 'vite'
const stripBootstrapAlerts={
  postcssPlugin:'resbev-strip-bootstrap-alerts',
  Rule(rule) {
    if(rule.selector.split(',').some(selector=>/\.alert(?:-|\b)/.test(selector.trim())))rule.remove()
  }
}
export default defineConfig({css:{postcss:{plugins:[stripBootstrapAlerts]}},base:'./',build:{outDir:'../public',emptyOutDir:false,manifest:true}})
