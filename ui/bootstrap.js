/* Keep the upstream PDF.js distribution intact; all custom behavior lives here. */
document.addEventListener('webviewerloaded', () => {
  const options = window.PDFViewerApplicationOptions;
  const values = {
    defaultUrl: '', disablePreferences: true, localeProperties: { lang: 'zh-CN' },
    viewerCssTheme: 0, defaultZoomValue: '100', viewOnLoad: 1,
    sidebarViewOnLoad: 0, scrollModeOnLoad: 0, spreadModeOnLoad: 0,
    annotationEditorMode: -1, annotationMode: 1, enableScripting: false,
    enableAltText: false, enableAltTextModelDownload: false, enableGuessAltText: false,
    enableSignatureEditor: false, enableComment: false, enableSplitMerge: false,
    enableMerge: false, enableWebGPU: false, enableHWA: true,
    supportsDownloading: false, externalLinkTarget: 2, cursorToolOnLoad: 1,
    disableHistory: true, toolbarDensity: 1,
  };
  for (const [key, value] of Object.entries(values)) options.set(key, value);
  window.PDFViewerApplication.initializedPromise.then(() => {
    const script = document.createElement('script');
    script.src = 'classroom://app/ui/customize.js';
    document.head.append(script);
  });
});
