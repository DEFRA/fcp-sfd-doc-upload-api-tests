export default {
  paths: ['features/upload-journey/**/*.feature'],
  require: ['features/support/**/*.js', 'features/step-definitions/**/*.js'],
  format: [
    'progress-bar',
    'allure-cucumberjs/reporter:allure-results/report.json'
  ],
  formatOptions: {
    resultsDir: 'allure-results',
    links: {
      issue: {
        pattern: [/@issue=(.*)/],
        urlTemplate: 'https://eaflood.atlassian.net/browse/%s',
        nameTemplate: '%s'
      }
    }
  },
  parallel: 1
}
