(() => {
  const app = window.PDFViewerApplication;
  const root = document.documentElement;
  const $ = id => document.getElementById(id);
  let documentId = null;
  let opening = Promise.resolve();
  let selectionAllowed = false;
  let presenting = false;
  let readingState = null;
  let entering = false;
  let presentationGeneration = 0;
  let restoreTimer = null;
  let menuExpanded = false;
  let readingLayoutGeneration = 0;
  let readingFitMode = null;

  function centerReadingView() {
    const viewer = app.pdfViewer;
    const page = viewer.getPageView(viewer.currentPageNumber - 1)?.div;
    if (!page) return;
    const pages = [...(page.closest('.spread')?.querySelectorAll('.page') || [page])];
    const boxes = pages.map(element => element.getBoundingClientRect());
    const left = Math.min(...boxes.map(box => box.left));
    const right = Math.max(...boxes.map(box => box.right));
    const container = viewer.container;
    const viewport = container.getBoundingClientRect();
    container.scrollLeft += (left + right) / 2 - (viewport.left + container.clientWidth / 2);
  }

  function adjustReadingView(fitMode = null) {
    readingFitMode = fitMode;
    const generation = ++readingLayoutGeneration;
    const document = app.pdfDocument;
    const viewer = app.pdfViewer;
    const pageNumber = viewer.currentPageNumber;
    const isCurrent = () => generation === readingLayoutGeneration && document
      && app.pdfDocument === document && !presenting && !entering;
    const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
    (async () => {
      // PDF.js changes both page dimensions and scroll offsets synchronously.
      // Center after its update, rather than preserving an old horizontal anchor.
      await nextFrame();
      if (!isCurrent()) return;
      if (fitMode) {
        const page = viewer.getPageView(pageNumber - 1)?.div;
        if (!page) return;
        const pages = [...(page.closest('.spread')?.querySelectorAll('.page') || [page])];
        const pdfPages = await Promise.all(pages.map(element => document.getPage(Number(element.dataset.pageNumber))));
        if (!isCurrent()) return;
        // A spread can contain different page sizes and rotations; fitting two
        // copies of the current page's width can still clip the other page.
        const viewports = pdfPages.map(pdfPage => pdfPage.getViewport({
          scale: 96 / 72, rotation: (pdfPage.rotate + viewer.pagesRotation) % 360,
        }));
        viewer.currentScaleValue = fitMode;
        if (viewports.length > 1) {
          const width = viewports.reduce((sum, viewport) => sum + viewport.width, 0);
          let scale = (viewer.container.clientWidth - 40) / width;
          if (fitMode === 'page-fit') {
            scale = Math.min(scale, (viewer.container.clientHeight - 40) / Math.max(...viewports.map(viewport => viewport.height)));
          }
          viewer.currentScale = Math.max(0.1, Math.min(10, scale));
        }
        viewer.scrollPageIntoView({ pageNumber });
      }
      await nextFrame();
      if (isCurrent()) centerReadingView();
    })().catch(() => {
      if (isCurrent()) showError('暂时无法调整页面布局，请重试。');
    });
  }

  function setPresentationMenu(expanded) {
    menuExpanded = presenting && !!expanded;
    $('presentationControls').hidden = !menuExpanded;
    const toggle = $('presentationMenuToggle');
    toggle.hidden = !presenting;
    toggle.setAttribute('aria-expanded', String(menuExpanded));
    toggle.title = menuExpanded ? '收起放映菜单' : '展开放映菜单';
    toggle.setAttribute('aria-label', toggle.title);
  }

  function cancelRestore() {
    if (restoreTimer !== null) clearTimeout(restoreTimer);
    restoreTimer = null;
  }

  function button(id, text, title, onClick, className = 'classroomButton') {
    const control = document.createElement('button');
    control.id = id;
    control.type = 'button';
    control.className = className;
    control.title = title;
    control.setAttribute('aria-label', title);
    if (text) {
      const label = document.createElement('span');
      label.textContent = text;
      control.append(label);
    }
    control.addEventListener('click', onClick);
    return control;
  }

  function setSelection(allowed) {
    selectionAllowed = !!allowed;
    root.classList.toggle('selection-disabled', !selectionAllowed);
    document.getSelection()?.removeAllRanges();
    app.eventBus.dispatch('switchcursortool', { source: app, tool: selectionAllowed ? 0 : 1 });
    const toggle = $('selectionToggle');
    if (toggle) {
      toggle.setAttribute('aria-checked', String(selectionAllowed));
      toggle.querySelector('span').textContent = selectionAllowed ? '允许选择文字' : '禁止选择文字';
      toggle.title = selectionAllowed ? '点击关闭文字选择，恢复拖动阅读' : '点击允许选择和复制 PDF 文字';
      toggle.setAttribute('aria-label', selectionAllowed ? '文字选择已开启，点击切换为拖动阅读' : '拖动阅读，点击开启文字选择');
    }
  }

  function showError(message) {
    $('readerMessageText').textContent = message;
    $('readerMessage').hidden = false;
  }

  function updateControls() {
    const loaded = !!app.pdfDocument;
    const page = app.page || 1;
    const count = app.pagesCount || 0;
    $('classroomPresentation').disabled = !loaded || entering;
    $('classroomFit').disabled = !loaded;
    $('classroomRotate').disabled = !loaded;
    $('classroomLayout').disabled = !loaded;
    $('presentationPrevious').disabled = !loaded || page <= 1;
    $('presentationNext').disabled = !loaded || page >= count;
    $('presentationPage').textContent = `${page} / ${count}`;
  }

  function fitPresentation() {
    if (!presenting || !app.pdfDocument) return;
    app.pdfViewer.currentScaleValue = 'page-fit';
  }

  async function enterPresentation() {
    if (presenting || entering || !app.pdfDocument) return;
    cancelRestore();
    ++readingLayoutGeneration;
    const generation = ++presentationGeneration;
    const activeId = documentId;
    const activeDocument = app.pdfDocument;
    const isCurrent = () => generation === presentationGeneration && presenting
      && documentId === activeId && app.pdfDocument === activeDocument;
    entering = true;
    const viewer = app.pdfViewer;
    readingState = { scale: viewer.currentScaleValue, scroll: viewer.scrollMode,
      spread: viewer.spreadMode, page: app.page };
    presenting = true;
    root.classList.add('classroom-presenting');
    setPresentationMenu(false);
    updateControls();
    // The page uses the whole screen; controls appear only on request.
    try {
      const accepted = await window.reader.setPresentationWindow(true);
      if (!isCurrent()) return;
      if (!accepted) throw new Error('Fullscreen unavailable');
      app.eventBus.dispatch('presentationmodechanged', { source: app, state: 3 });
      viewer.scrollMode = 3;
      viewer.spreadMode = 0;
      app.page = readingState.page;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (!isCurrent()) return;
      fitPresentation();
      setTimeout(() => { if (isCurrent()) fitPresentation(); }, 100);
      viewer.focus();
    } catch {
      if (isCurrent()) { await exitPresentation(); showError('暂时无法进入放映，请重试。'); }
    } finally {
      if (generation === presentationGeneration) { entering = false; updateControls(); }
    }
  }

  async function exitPresentation(fromNative = false) {
    if (!presenting && !entering) return;
    cancelRestore();
    const generation = ++presentationGeneration;
    const activeId = documentId;
    const activeDocument = app.pdfDocument;
    const restore = readingState;
    const page = app.page;
    presenting = false;
    entering = false;
    root.classList.remove('classroom-presenting');
    setPresentationMenu(false);
    // Normalize reading synchronously, even if the native fullscreen reply is
    // delayed or a new file starts loading before that reply arrives.
    app.eventBus.dispatch('presentationmodechanged', { source: app, state: 1 });
    const viewer = app.pdfViewer;
    if (restore) {
      viewer.scrollMode = restore.scroll;
      viewer.spreadMode = restore.spread;
      viewer.currentScaleValue = restore.scale;
      app.page = page;
    }
    setSelection(selectionAllowed);
    updateControls();
    if (!fromNative) await window.reader.setPresentationWindow(false);
    if (generation !== presentationGeneration || documentId !== activeId || app.pdfDocument !== activeDocument) return;
    if (restore) {
      restoreTimer = setTimeout(() => {
        restoreTimer = null;
        if (!presenting && generation === presentationGeneration && documentId === activeId
          && app.pdfDocument === activeDocument) {
          viewer.currentScaleValue = restore.scale;
          app.page = page;
        }
      }, 100);
    }
  }

  async function loadDescriptor(descriptor) {
    if (!descriptor) return;
    if (descriptor.error) { showError(descriptor.error); return; }
    if (presenting || entering) await exitPresentation();
    ++presentationGeneration;
    cancelRestore();
    ++readingLayoutGeneration;
    const previousId = documentId;
    documentId = descriptor.id;
    readingFitMode = null;
    setSelection(false);
    $('readerMessage').hidden = true;
    $('emptyState').hidden = true;
    $('documentName').textContent = descriptor.name;
    $('documentName').title = descriptor.name;
    try {
      await app.open({ url: descriptor.url, originalUrl: descriptor.url, filename: descriptor.name, isEvalSupported: false });
      await app.pdfViewer.firstPagePromise;
      const firstPage = await app.pdfDocument.getPage(1);
      const naturalWidth = firstPage.getViewport({ scale: 96 / 72 }).width;
      app.pdfViewer.currentScale = Math.min(1, ($('viewerContainer').clientWidth - 40) / naturalWidth);
      document.title = `${descriptor.name} · ChalkViewPDF`;
      if (previousId) window.reader.releaseDocument(previousId);
    } catch {
      showError('这份 PDF 暂时无法显示。请确认文件完整，或重新选择文件。');
      $('emptyState').hidden = !!app.pdfDocument;
    }
    updateControls();
  }

  function enqueueOpen(descriptor) {
    opening = opening.then(() => loadDescriptor(descriptor)).catch(error => showError(error.message));
    return opening;
  }

  async function chooseDocument() {
    const descriptor = await window.reader.chooseDocument();
    if (descriptor) enqueueOpen(descriptor);
  }

  function buildToolbar() {
    const toolbar = $('toolbarViewer');
    // Scope toolbar sizing/masks to its actual controls, never descendant menus.
    for (const id of ['viewsManagerToggleButton', 'zoomOutButton', 'zoomInButton', 'previous',
      'next', 'viewFindButton', 'printButton', 'secondaryToolbarToggleButton']) {
      $(id).classList.add('classroomToolbarButton');
    }
    const left = $('toolbarViewerLeft');
    const middle = $('toolbarViewerMiddle');
    const right = $('toolbarViewerRight');
    const nav = document.createElement('div');
    nav.id = 'classroomNavigation';
    const pageGroup = $('pageNumber').closest('.toolbarHorizontalGroup').parentElement;
    const actualPageGroup = pageGroup.contains($('numPages')) ? pageGroup : pageGroup.parentElement;
    nav.append($('previous'), actualPageGroup, $('next'));
    const fileName = document.createElement('span');
    fileName.id = 'documentName';
    fileName.textContent = 'ChalkViewPDF';
    left.append(button('openDocument', '', '打开 PDF 文件', chooseDocument));
    left.append(fileName);
    middle.append(nav);
    const fit = button('classroomFit', '', '切换适合宽度 / 适合整页', () => {
      const mode = readingFitMode === 'page-width' || app.pdfViewer.currentScaleValue === 'page-width' ? 'page-fit' : 'page-width';
      app.pdfViewer.currentScaleValue = mode;
      adjustReadingView(mode);
    });
    middle.insertBefore(fit, nav);
    middle.append(button('classroomRotate', '', '顺时针旋转页面', () => app.rotatePages(90)));
    middle.append(button('classroomLayout', '', '切换单页 / 双页阅读', () => {
      app.pdfViewer.spreadMode = app.pdfViewer.spreadMode === 0 ? 1 : 0;
      $('classroomLayout').setAttribute('aria-pressed', String(app.pdfViewer.spreadMode !== 0));
      adjustReadingView('page-width');
    }));
    for (const id of ['zoomInButton', 'zoomOutButton']) {
      $(id).addEventListener('click', () => adjustReadingView(), true);
    }
    $('scaleSelect').addEventListener('change', () => {
      const mode = $('scaleSelect').value;
      adjustReadingView(['page-width', 'page-fit'].includes(mode) ? mode : null);
    }, true);

    const searchGroup = $('viewFindButton').parentElement;
    right.prepend(searchGroup);
    const toggle = button('selectionToggle', '', '切换是否允许选择文字', () => setSelection(!selectionAllowed));
    toggle.setAttribute('role', 'switch');
    toggle.append(document.createElement('span'));
    toggle.querySelector('span').className = 'visuallyHidden';
    right.prepend(toggle);
    right.append(button('classroomPresentation', '放映', '开始逐页放映', enterPresentation));
    const defaultApps = button('defaultAppsButton', '设置 PDF 打开方式', '在 Windows 中选择默认 PDF 阅读器', () => window.reader.openDefaultApps(), 'toolbarButton labeled');
    $('secondaryToolbarButtonContainer').append(defaultApps);
    $('secondaryToolbarButtonContainer').append(button('licensesButton', '关于与开源许可', '查看程序版本和第三方开源许可', () => {
      app.secondaryToolbar.close();
      window.reader.showLicenses();
    }, 'toolbarButton labeled'));
    $('secondaryOpenFile').addEventListener('click', event => {
      event.stopImmediatePropagation(); chooseDocument(); app.secondaryToolbar.close();
    }, true);
    $('presentationMode').addEventListener('click', event => {
      event.stopImmediatePropagation(); enterPresentation(); app.secondaryToolbar.close();
    }, true);
    new ResizeObserver(entries => {
      const height = Math.ceil(entries[0].borderBoxSize?.[0]?.blockSize || toolbar.getBoundingClientRect().height);
      // Fullscreen hides this toolbar. Keep the last reading height, and make
      // layout writes in the next frame instead of inside observer delivery.
      if (!height) return;
      requestAnimationFrame(() => {
        const value = `${Math.max(64, height)}px`;
        if (root.style.getPropertyValue('--toolbar-height') !== value) root.style.setProperty('--toolbar-height', value);
      });
    }).observe(toolbar);
  }

  function buildFindBar() {
    const bar = $('findbar');
    const input = $('findInput');
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', '在文档中查找');
    input.setAttribute('aria-label', '查找文字');

    const clear = button('findClear', '', '清除查找文字', () => {
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    });
    clear.disabled = !input.value;
    input.addEventListener('input', () => { clear.disabled = !input.value; });
    input.parentElement.append(clear);

    const close = () => {
      app.findBar.close();
      $('viewFindButton').focus();
    };
    const navigation = $('findNextButton').parentElement;
    $('findPreviousButton').setAttribute('aria-label', '上一个匹配项');
    $('findNextButton').setAttribute('aria-label', '下一个匹配项');
    navigation.append(button('findClose', '', '关闭查找', close));
    bar.addEventListener('keydown', event => {
      if (event.key === 'Escape') close();
    });

    const options = document.createElement('div');
    options.id = 'findOptions';
    options.hidden = true;
    options.append($('findbarOptionsOneContainer'), $('findbarOptionsTwoContainer'));
    const toggle = button('findOptionsToggle', '选项', '展开查找选项', () => {
      options.hidden = !options.hidden;
      toggle.setAttribute('aria-expanded', String(!options.hidden));
      toggle.title = options.hidden ? '展开查找选项' : '收起查找选项';
    });
    toggle.removeAttribute('aria-label');
    toggle.setAttribute('aria-controls', options.id);
    toggle.setAttribute('aria-expanded', 'false');

    const status = document.createElement('div');
    status.id = 'findStatusRow';
    status.append(toggle, $('findbarMessageContainer'));
    bar.append(status, options);
  }

  function buildOverlays() {
    const printDialog = $('printServiceDialog');
    const printTitle = printDialog.querySelector('.row > span');
    printTitle.id = 'printProgressTitle';
    printDialog.setAttribute('aria-labelledby', printTitle.id);
    printDialog.querySelector('progress').setAttribute('aria-labelledby', printTitle.id);
    const printPercent = printDialog.querySelector('.relative-progress');
    printPercent.id = 'printProgressPercent';
    printPercent.setAttribute('aria-live', 'polite');
    const empty = document.createElement('div');
    empty.id = 'emptyState';
    const title = document.createElement('h1');
    title.textContent = 'ChalkViewPDF';
    const hint = document.createElement('p');
    hint.textContent = '打开 PDF，或把文件拖到这里';
    empty.append(title, hint, button('emptyOpen', '打开 PDF', '选择要阅读的 PDF 文件', chooseDocument));
    $('mainContainer').append(empty);

    const controls = document.createElement('div');
    controls.id = 'presentationControls';
    controls.hidden = true;
    controls.setAttribute('role', 'toolbar');
    controls.setAttribute('aria-label', '放映控制');
    const page = document.createElement('span');
    page.id = 'presentationPage';
    controls.append(button('presentationPrevious', '上一页', '放映上一页', () => app.pdfViewer.previousPage()), page,
      button('presentationNext', '下一页', '放映下一页', () => app.pdfViewer.nextPage()),
      button('presentationExit', '退出放映', '退出放映并返回阅读', () => exitPresentation()));
    const menuToggle = button('presentationMenuToggle', '', '展开放映菜单', () => setPresentationMenu(!menuExpanded));
    menuToggle.hidden = true;
    menuToggle.setAttribute('aria-controls', 'presentationControls');
    menuToggle.setAttribute('aria-expanded', 'false');
    document.body.append(controls, menuToggle);
    for (const element of [controls, menuToggle]) {
      element.addEventListener('pointerdown', event => event.stopPropagation());
      element.addEventListener('mousedown', event => event.stopPropagation());
    }

    const message = document.createElement('div');
    message.id = 'readerMessage';
    message.hidden = true;
    message.setAttribute('role', 'alert');
    const text = document.createElement('span');
    text.id = 'readerMessageText';
    message.append(text, button('readerMessageClose', '关闭', '关闭提示', () => { message.hidden = true; }));
    document.body.append(message);
  }

  buildToolbar();
  buildFindBar();
  buildOverlays();
  let viewportWidth = 0;
  let viewportHeight = 0;
  new ResizeObserver(() => {
    const container = app.pdfViewer.container;
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === viewportWidth && height === viewportHeight) return;
    viewportWidth = width;
    viewportHeight = height;
    // Scrollbar and window changes can settle after the button's first layout.
    // Refit/recenter against the final viewport, without affecting hand dragging.
    if (app.pdfDocument && !presenting && !entering) adjustReadingView(readingFitMode);
  }).observe(app.pdfViewer.container);
  setSelection(false);
  updateControls();
  app.eventBus.on('pagechanging', () => {
    updateControls();
    // Let PDF.js attach the newly selected page before recomputing its scale.
    // A synchronous scale change can otherwise make its visibility calculation
    // select the previous page again while nextPage() is still running.
    if (presenting) requestAnimationFrame(fitPresentation);
  });
  app.eventBus.on('pagesloaded', updateControls);
  app.eventBus.on('documentloaded', updateControls);
  app.eventBus.on('rotationchanging', () => { if (presenting) fitPresentation(); });
  window.addEventListener('resize', () => { if (presenting) requestAnimationFrame(fitPresentation); });
  window.reader.onFullscreenExit(() => exitPresentation(true));
  window.reader.onDocument(enqueueOpen);
  window.reader.ready().then(enqueueOpen);

  document.addEventListener('selectstart', event => {
    if ((!selectionAllowed || presenting) && event.target.closest?.('#viewerContainer')) event.preventDefault();
  }, true);
  document.addEventListener('keydown', event => {
    const editable = event.target.closest?.('input, textarea, select, [contenteditable="true"]');
    if (event.key === ' ' && event.target.closest?.('button')) {
      // Keep the native Space activation on the focused button; prevent the
      // upstream viewer's window-level shortcut from advancing a page instead.
      event.stopImmediatePropagation();
      return;
    }
    if (presenting && (editable || document.querySelector('dialog[open]'))) {
      event.stopImmediatePropagation();
      return;
    }
    if (!presenting && !editable && !event.ctrlKey && !event.metaKey && !event.altKey
      && ['s', 'h'].includes(event.key.toLowerCase())) {
      event.preventDefault(); event.stopImmediatePropagation();
      setSelection(event.key.toLowerCase() === 's');
      return;
    }
    if ((event.ctrlKey || event.metaKey) && ['o', 's'].includes(event.key.toLowerCase())) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (event.key.toLowerCase() === 'o') chooseDocument();
      return;
    }
    if (event.key === 'F5') {
      event.preventDefault(); event.stopImmediatePropagation();
      if (presenting) exitPresentation(); else enterPresentation();
      return;
    }
    if (!presenting) return;
    const next = ['ArrowRight', 'ArrowDown', 'PageDown', ' '];
    const previous = ['ArrowLeft', 'ArrowUp', 'PageUp'];
    if (next.includes(event.key) || previous.includes(event.key) || ['Escape', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (event.key === 'Escape') exitPresentation();
      else if (event.key === 'Home') app.page = 1;
      else if (event.key === 'End') app.page = app.pagesCount;
      else if (previous.includes(event.key) || (event.key === ' ' && event.shiftKey)) app.pdfViewer.previousPage();
      else app.pdfViewer.nextPage();
    }
  }, true);

  let pointerStart = null;
  $('viewerContainer').addEventListener('pointerdown', event => {
    if (!presenting || event.button !== 0) return;
    pointerStart = { x: event.clientX, y: event.clientY, at: performance.now(), id: event.pointerId };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  $('viewerContainer').addEventListener('pointerup', event => {
    if (!presenting || !pointerStart || pointerStart.id !== event.pointerId) return;
    const dx = event.clientX - pointerStart.x;
    const dy = event.clientY - pointerStart.y;
    const duration = performance.now() - pointerStart.at;
    pointerStart = null;
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      if (dx < 0) app.pdfViewer.nextPage(); else app.pdfViewer.previousPage();
    } else if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && duration < 500) app.pdfViewer.nextPage();
  });
  $('viewerContainer').addEventListener('pointercancel', () => { pointerStart = null; });
  let lastWheel = 0;
  $('viewerContainer').addEventListener('wheel', event => {
    if (!presenting) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (performance.now() - lastWheel < 280 || Math.abs(event.deltaY) < 2) return;
    lastWheel = performance.now();
    if (event.deltaY > 0) app.pdfViewer.nextPage(); else app.pdfViewer.previousPage();
  }, { passive: false, capture: true });
  document.addEventListener('dragover', event => { event.preventDefault(); });
  document.addEventListener('drop', async event => {
    event.preventDefault(); event.stopImmediatePropagation();
    const file = event.dataTransfer?.files[0];
    if (file) enqueueOpen(await window.reader.openDroppedFile(file));
  }, true);
})();
