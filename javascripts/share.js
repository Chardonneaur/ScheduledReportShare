(function () {
  var rootSelector = '.emailReports';
  var actionClass = 'scheduled-report-share-action';
  var toolbarClass = 'scheduled-report-share-toolbar';
  var panelClass = 'scheduled-report-share-panel';
  var toggleClass = 'scheduled-report-share-toggle';
  var enhancedFlag = 'scheduledReportShareEnhanced';
  var headerFlag = 'scheduledReportShareHeaderEnhanced';
  var panelFlag = 'scheduledReportSharePanelEnhanced';

  function translate(key, fallback) {
    if (window.CoreHome && typeof window.CoreHome.translate === 'function') {
      try {
        return window.CoreHome.translate(key);
      } catch (e) {
      }
    }

    if (window._pk_translate) {
      try {
        return window._pk_translate(key);
      } catch (e) {
      }
    }

    return fallback || key;
  }

  function apiPost(method, data) {
    var payload = Object.assign({}, data || {});

    if (window.CoreHome && window.CoreHome.AjaxHelper && typeof window.CoreHome.AjaxHelper.post === 'function') {
      var params = { method: method };
      if (payload.idSite) {
        params.idSite = payload.idSite;
        delete payload.idSite;
      }
      return window.CoreHome.AjaxHelper.post(params, payload);
    }

    // FIX Bug 2: Matomo runs jQuery in noConflict mode — use window.jQuery first,
    // not window.$ which may be undefined or a different library.
    var jq = window.jQuery || window.$;
    if (!jq || typeof jq.ajax !== 'function') {
      return Promise.reject(new Error('jQuery not available'));
    }

    payload.method = method;
    payload.module = 'API';
    payload.format = 'JSON';

    return jq.ajax({
      url: 'index.php',
      method: 'POST',
      dataType: 'json',
      data: payload
    });
  }

  function getReports() {
    return Object.values((window.ReportPlugin && window.ReportPlugin.reportList) || {});
  }

  function getReportRows(root) {
    return Array.prototype.slice.call(root.querySelectorAll('tbody tr')).filter(function (row) {
      return row.querySelector('button.table-action');
    });
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function extractError(error) {
    if (error && error.message) {
      return error.message;
    }

    if (error && error.responseJSON && error.responseJSON.message) {
      return error.responseJSON.message;
    }

    return 'Unexpected error';
  }

  function unwrapValue(response) {
    return response && response.value ? response.value : response;
  }

  function ensureHeaders(root) {
    var table = root.querySelector('table');
    if (!table || table.getAttribute('data-' + headerFlag) === '1') {
      return;
    }

    var headerRow = table.querySelector('thead tr');
    if (!headerRow) {
      return;
    }

    var exportHeader = document.createElement('th');
    exportHeader.textContent = translate('ScheduledReportShare_Export', 'Export');
    exportHeader.className = 'scheduled-report-share-header';

    var duplicateHeader = document.createElement('th');
    duplicateHeader.textContent = translate('ScheduledReportShare_Duplicate', 'Duplicate');
    duplicateHeader.className = 'scheduled-report-share-header';

    var deleteHeader = headerRow.lastElementChild;
    headerRow.insertBefore(exportHeader, deleteHeader);
    headerRow.insertBefore(duplicateHeader, deleteHeader);
    table.setAttribute('data-' + headerFlag, '1');
  }

  function createActionButton(iconClass, title, onClick) {
    var button = document.createElement('a');
    button.href = '#';
    button.className = 'table-action ' + actionClass;
    button.title = title;
    button.setAttribute('aria-label', title);
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });

    var icon = document.createElement('span');
    icon.className = iconClass;
    button.appendChild(icon);

    return button;
  }

  function renderChips(container, values, emptyText) {
    if (!container) {
      return;
    }

    if (!values.length) {
      container.innerHTML = '<span class="scheduled-report-share-empty">' + escapeHtml(emptyText) + '</span>';
      return;
    }

    container.innerHTML = values.map(function (value) {
      return '<span class="scheduled-report-share-chip">' + escapeHtml(value.label || value) + '</span>';
    }).join('');
  }

  function setStatus(panel, message, isError) {
    var node = panel.querySelector('.scheduled-report-share-status');
    if (!node) {
      return;
    }

    node.textContent = message || '';
    node.className = 'scheduled-report-share-status' + (isError ? ' is-error' : ' is-success');
  }

  function showPanel(panel) {
    panel.style.display = '';
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function togglePanel(panel) {
    panel.style.display = panel.style.display === 'none' ? '' : 'none';
    if (panel.style.display !== 'none') {
      panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function buildLocalExportPayload(report) {
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      source: {
        idReport: report.idreport,
        idSite: report.idsite,
        login: report.login || ''
      },
      report: {
        description: report.description || '',
        period: report.period || 'week',
        hour: parseInt(report.hour, 10) || 0,
        type: report.type || 'email',
        format: report.format || 'html',
        reports: Array.isArray(report.reports) ? report.reports : [],
        parameters: report.parameters || {},
        periodParam: report.periodParam || report.period_param || report.period || 'week',
        evolutionPeriodFor: report.evolutionPeriodFor || 'prev',
        evolutionPeriodN: report.evolutionPeriodN || 0,
        segment: report.idsegment ? { idSegment: report.idsegment } : null
      }
    };
  }

  function populateTargets(panel) {
    var siteSelect = panel.querySelector('.scheduled-report-share-site-select');
    var userSelect = panel.querySelector('.scheduled-report-share-user-select');

    siteSelect.innerHTML = '<option value="">Loading websites...</option>';
    userSelect.innerHTML = '<option value="">Loading users...</option>';

    apiPost('ScheduledReportShare.getAvailableTargets', {}).then(function (response) {
      var data = unwrapValue(response);
      var sites = Array.isArray(data.sites) ? data.sites : [];
      var users = Array.isArray(data.users) ? data.users : [];

      siteSelect.innerHTML = ['<option value="">Choose website</option>'].concat(
        sites.map(function (site) {
          return '<option value="' + escapeHtml(site.idsite) + '">' + escapeHtml(site.name) + '</option>';
        })
      ).join('');

      userSelect.innerHTML = ['<option value="">Choose user</option>'].concat(
        users.map(function (login) {
          return '<option value="' + escapeHtml(login) + '">' + escapeHtml(login) + '</option>';
        })
      ).join('');

      if (sites.length && !panel._state.selectedSites.length) {
        panel._state.selectedSites = [{ id: String(sites[0].idsite), label: sites[0].name }];
        renderChips(panel.querySelector('.scheduled-report-share-selected-sites'), panel._state.selectedSites, 'No website selected');
      }
    }).catch(function (error) {
      siteSelect.innerHTML = '<option value="">Unable to load websites</option>';
      userSelect.innerHTML = '<option value="">Unable to load users</option>';
      setStatus(panel, extractError(error), true);
    });
  }

  function buildDuplicateDialog(root) {
    if (root._scheduledReportShareDuplicateDialog) {
      return root._scheduledReportShareDuplicateDialog;
    }

    var dialog = document.createElement('div');
    dialog.className = 'scheduled-report-share-dialog';
    dialog.style.display = 'none';
    dialog.innerHTML = ''
      + '<div class="scheduled-report-share-dialog-backdrop"></div>'
      + '<div class="scheduled-report-share-dialog-content">'
      + '  <div class="scheduled-report-share-dialog-header">'
      + '    <h3>Duplicate scheduled report</h3>'
      + '    <button type="button" class="btn-flat scheduled-report-share-dialog-close">Close</button>'
      + '  </div>'
      + '  <p class="scheduled-report-share-dialog-report"></p>'
      + '  <div class="scheduled-report-share-field">'
      + '    <label>Destination website</label>'
      + '    <select class="scheduled-report-share-dialog-site browser-default"></select>'
      + '  </div>'
      + '  <div class="scheduled-report-share-field">'
      + '    <label>Destination user (optional)</label>'
      + '    <select class="scheduled-report-share-dialog-user browser-default"></select>'
      + '  </div>'
      + '  <div class="scheduled-report-share-status"></div>'
      + '  <div class="scheduled-report-share-actions">'
      + '    <button type="button" class="btn scheduled-report-share-dialog-submit">Duplicate</button>'
      + '  </div>'
      + '</div>';

    document.body.appendChild(dialog);

    dialog._state = {
      report: null,
      loaded: false
    };

    function closeDialog() {
      dialog.style.display = 'none';
      dialog._state.report = null;
      setStatus(dialog, '', false);
    }

    dialog.querySelector('.scheduled-report-share-dialog-close').addEventListener('click', closeDialog);
    dialog.querySelector('.scheduled-report-share-dialog-backdrop').addEventListener('click', closeDialog);

    dialog.querySelector('.scheduled-report-share-dialog-submit').addEventListener('click', function () {
      var report = dialog._state.report;
      var siteId = dialog.querySelector('.scheduled-report-share-dialog-site').value;
      var user = dialog.querySelector('.scheduled-report-share-dialog-user').value;

      if (!report) {
        setStatus(dialog, 'No report selected.', true);
        return;
      }
      if (!siteId) {
        setStatus(dialog, 'Select a destination website.', true);
        return;
      }

      setStatus(dialog, 'Duplicating...', false);
      apiPost('ScheduledReportShare.duplicateReportConfiguration', {
        idSite: siteId,
        idReport: report.idreport,
        idSites: siteId,
        targetLogins: user || ''
      }).then(function (response) {
        setStatus(dialog, 'Duplicated ' + unwrapValue(response).count + ' report(s).', false);
        setTimeout(closeDialog, 500);
      }).catch(function (error) {
        setStatus(dialog, extractError(error), true);
      });
    });

    root._scheduledReportShareDuplicateDialog = dialog;
    return dialog;
  }

  function populateDuplicateDialog(dialog) {
    var siteSelect = dialog.querySelector('.scheduled-report-share-dialog-site');
    var userSelect = dialog.querySelector('.scheduled-report-share-dialog-user');
    siteSelect.innerHTML = '<option value="">Loading websites...</option>';
    userSelect.innerHTML = '<option value="">Loading users...</option>';

    // Use AjaxHelper.fetch (same API as goalThresholds.js — proven to work).
    // Avoid AjaxHelper.post: it may not exist as a static method in all
    // Matomo 5 builds, and the jQuery fallback was silently returning an
    // array-wrapped response that left data.sites undefined.
    var AjaxHelper = window.CoreHome && window.CoreHome.AjaxHelper;
    var promise;

    // Resolve current idSite the same way goalThresholds.js does
    var idSite = (window.CoreHome && window.CoreHome.MatomoUrl &&
                  window.CoreHome.MatomoUrl.urlParsed &&
                  window.CoreHome.MatomoUrl.urlParsed.value &&
                  window.CoreHome.MatomoUrl.urlParsed.value.idSite)
               || (new URLSearchParams(window.location.search)).get('idSite')
               || '';

    if (AjaxHelper && typeof AjaxHelper.fetch === 'function') {
      promise = AjaxHelper.fetch({ method: 'ScheduledReportShare.getAvailableTargets', idSite: idSite });
    } else {
      // Fallback: native fetch with session credentials (no jQuery dependency)
      promise = window.fetch(
        'index.php?module=API&method=ScheduledReportShare.getAvailableTargets&format=JSON&idSite=' + encodeURIComponent(idSite),
        { credentials: 'same-origin' }
      ).then(function (r) { return r.json(); });
    }

    return promise.then(function (response) {
      // Matomo's JSON renderer wraps associative PHP arrays in an outer array:
      // [{sites:[...], users:[...]}] — unwrap it when present.
      var data = response;
      if (Array.isArray(data) && data.length === 1 && data[0] && typeof data[0] === 'object') {
        data = data[0];
      }

      var sites = Array.isArray(data.sites) ? data.sites : [];
      var users = Array.isArray(data.users) ? data.users : [];

      siteSelect.innerHTML = ['<option value="">Choose website</option>'].concat(
        sites.map(function (site) {
          return '<option value="' + escapeHtml(site.idsite) + '">' + escapeHtml(site.name) + '</option>';
        })
      ).join('');
      userSelect.innerHTML = ['<option value="">Current user</option>'].concat(
        users.map(function (login) {
          return '<option value="' + escapeHtml(login) + '">' + escapeHtml(login) + '</option>';
        })
      ).join('');
    }).catch(function (error) {
      siteSelect.innerHTML = '<option value="">Unable to load websites</option>';
      userSelect.innerHTML = '<option value="">Unable to load users</option>';
      setStatus(dialog, extractError(error), true);
    });
  }

  function openDuplicateDialog(root, report) {
    var dialog = buildDuplicateDialog(root);
    dialog._state.report = report;
    dialog.querySelector('.scheduled-report-share-dialog-report').textContent = 'Report: ' + report.description;
    setStatus(dialog, '', false);
    dialog.style.display = 'block';

    // Always re-fetch on every open — never cache blank/stale selects
    populateDuplicateDialog(dialog).then(function () {
      var siteSelect = dialog.querySelector('.scheduled-report-share-dialog-site');
      if (report.idsite) {
        siteSelect.value = String(report.idsite);
      }
    });
  }

  function buildPanel(root) {
    if (root.getAttribute('data-' + panelFlag) === '1') {
      return root.querySelector('.' + panelClass);
    }

    var actionBar = root.querySelector('.tableActionBar');
    if (!actionBar) {
      return null;
    }

    var panel = document.createElement('div');
    panel.className = panelClass;
    panel.style.display = 'none';
    panel.innerHTML = ''
      + '<div class="scheduled-report-share-grid">'
      + '  <div class="scheduled-report-share-field">'
      + '    <label>Website</label>'
      + '    <div class="scheduled-report-share-picker">'
      + '      <select class="scheduled-report-share-site-select browser-default"></select>'
      + '      <button type="button" class="btn scheduled-report-share-add-site">Add</button>'
      + '    </div>'
      + '    <div class="scheduled-report-share-selected-sites"></div>'
      + '  </div>'
      + '  <div class="scheduled-report-share-field">'
      + '    <label>User</label>'
      + '    <div class="scheduled-report-share-picker">'
      + '      <select class="scheduled-report-share-user-select browser-default"></select>'
      + '      <button type="button" class="btn scheduled-report-share-add-user">Add</button>'
      + '    </div>'
      + '    <div class="scheduled-report-share-selected-users"></div>'
      + '  </div>'
      + '</div>'
      + '<div class="scheduled-report-share-field">'
      + '  <label>JSON configuration</label>'
      + '  <textarea class="scheduled-report-share-json" rows="12"></textarea>'
      + '</div>'
      + '<div class="scheduled-report-share-meta">'
      + '  <div class="scheduled-report-share-selected-report"></div>'
      + '  <div class="scheduled-report-share-status"></div>'
      + '</div>'
      + '<div class="scheduled-report-share-actions">'
      + '  <button type="button" class="btn scheduled-report-share-run-import">Import</button>'
      + '  <button type="button" class="btn scheduled-report-share-run-duplicate">Duplicate Selected</button>'
      + '  <button type="button" class="btn-flat scheduled-report-share-clear">Clear</button>'
      + '</div>';

    actionBar.parentNode.insertBefore(panel, actionBar.nextSibling);
    root.setAttribute('data-' + panelFlag, '1');

    panel._state = {
      selectedSites: [],
      selectedUsers: [],
      selectedReport: null
    };

    panel.querySelector('.scheduled-report-share-add-site').addEventListener('click', function () {
      var select = panel.querySelector('.scheduled-report-share-site-select');
      var label = select.options[select.selectedIndex] && select.options[select.selectedIndex].text;
      var id = select.value;
      if (!id) {
        return;
      }

      if (!panel._state.selectedSites.some(function (site) { return site.id === id; })) {
        panel._state.selectedSites.push({ id: id, label: label });
      }
      renderChips(panel.querySelector('.scheduled-report-share-selected-sites'), panel._state.selectedSites, 'No website selected');
    });

    panel.querySelector('.scheduled-report-share-add-user').addEventListener('click', function () {
      var select = panel.querySelector('.scheduled-report-share-user-select');
      var login = select.value;
      if (!login) {
        return;
      }

      if (!panel._state.selectedUsers.some(function (user) { return user === login; })) {
        panel._state.selectedUsers.push(login);
      }
      renderChips(panel.querySelector('.scheduled-report-share-selected-users'), panel._state.selectedUsers, 'Current user');
    });

    panel.querySelector('.scheduled-report-share-run-import').addEventListener('click', function () {
      var json = panel.querySelector('.scheduled-report-share-json').value.trim();
      var siteIds = panel._state.selectedSites.map(function (site) { return site.id; }).join(', ');
      var users = panel._state.selectedUsers.join(', ');

      if (!json) {
        setStatus(panel, 'No JSON configuration provided.', true);
        return;
      }
      if (!siteIds) {
        setStatus(panel, 'Select at least one website.', true);
        return;
      }

      setStatus(panel, 'Importing...', false);
      apiPost('ScheduledReportShare.importReportConfiguration', {
        idSite: panel._state.selectedSites[0].id,
        reportConfiguration: json,
        idSites: siteIds,
        targetLogins: users
      }).then(function (response) {
        setStatus(panel, 'Imported ' + unwrapValue(response).count + ' report(s).', false);
      }).catch(function (error) {
        setStatus(panel, extractError(error), true);
      });
    });

    panel.querySelector('.scheduled-report-share-run-duplicate').addEventListener('click', function () {
      var siteIds = panel._state.selectedSites.map(function (site) { return site.id; }).join(', ');
      var users = panel._state.selectedUsers.join(', ');

      if (!panel._state.selectedReport) {
        setStatus(panel, 'Select a report to duplicate first.', true);
        return;
      }
      if (!siteIds) {
        setStatus(panel, 'Select at least one website.', true);
        return;
      }

      setStatus(panel, 'Duplicating...', false);
      apiPost('ScheduledReportShare.duplicateReportConfiguration', {
        idSite: panel._state.selectedSites[0].id,
        idReport: panel._state.selectedReport.idreport,
        idSites: siteIds,
        targetLogins: users
      }).then(function (response) {
        setStatus(panel, 'Duplicated ' + unwrapValue(response).count + ' report(s).', false);
      }).catch(function (error) {
        setStatus(panel, extractError(error), true);
      });
    });

    panel.querySelector('.scheduled-report-share-clear').addEventListener('click', function () {
      panel._state.selectedSites = [];
      panel._state.selectedUsers = [];
      panel._state.selectedReport = null;
      panel.querySelector('.scheduled-report-share-json').value = '';
      panel.querySelector('.scheduled-report-share-selected-report').textContent = '';
      renderChips(panel.querySelector('.scheduled-report-share-selected-sites'), [], 'No website selected');
      renderChips(panel.querySelector('.scheduled-report-share-selected-users'), [], 'Current user');
      setStatus(panel, '', false);
    });

    renderChips(panel.querySelector('.scheduled-report-share-selected-sites'), [], 'No website selected');
    renderChips(panel.querySelector('.scheduled-report-share-selected-users'), [], 'Current user');
    populateTargets(panel);

    return panel;
  }

  // FIX Bug 1: Export should only trigger a file download — no panel interaction.
  // Previously writeExport() called showPanel(panel) which wrongly opened the
  // import/duplicate panel every time the user clicked the per-row Export button.
  function writeExport(report, payload) {
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = window.URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'scheduled-report-' + report.idreport + '.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  }

  function enhanceToolbar(root) {
    var actionBar = root.querySelector('.tableActionBar');
    if (!actionBar || actionBar.querySelector('.' + toolbarClass)) {
      return;
    }

    var panel = buildPanel(root);
    var wrapper = document.createElement('div');
    wrapper.className = toolbarClass;

    var importButton = document.createElement('button');
    importButton.type = 'button';
    importButton.className = toggleClass;
    importButton.innerHTML = '<span class="icon-upload"></span> Import';
    importButton.addEventListener('click', function () {
      togglePanel(panel);
    });

    wrapper.appendChild(importButton);
    actionBar.appendChild(wrapper);
  }

  function enhanceRows(root) {
    var rows = getReportRows(root);
    var reports = getReports();
    var panel = buildPanel(root);

    rows.forEach(function (row, index) {
      if (row.getAttribute('data-' + enhancedFlag) === '1') {
        return;
      }

      var report = reports[index];
      var deleteCell = row.lastElementChild;
      if (!report || !deleteCell) {
        return;
      }

      var exportCell = document.createElement('td');
      exportCell.className = 'scheduled-report-share-cell';
      // FIX Bug 1: removed panel + message args — export only downloads the file now
      exportCell.appendChild(createActionButton('icon-export', 'Export', function () {
        writeExport(report, buildLocalExportPayload(report));
      }));

      var duplicateCell = document.createElement('td');
      duplicateCell.className = 'scheduled-report-share-cell';
      duplicateCell.appendChild(createActionButton('icon-content-copy', 'Duplicate', function () {
        openDuplicateDialog(root, report);
      }));

      row.insertBefore(exportCell, deleteCell);
      row.insertBefore(duplicateCell, deleteCell);
      row.setAttribute('data-' + enhancedFlag, '1');
    });
  }

  function enhance(root) {
    if (!root) {
      return;
    }

    ensureHeaders(root);
    buildPanel(root);
    buildDuplicateDialog(root);
    enhanceToolbar(root);
    enhanceRows(root);
  }

  function registerObserver(root) {
    if (root._scheduledReportShareObserver) {
      return;
    }

    var observer = new MutationObserver(function () {
      enhance(root);
    });
    observer.observe(root, { childList: true, subtree: true });
    root._scheduledReportShareObserver = observer;
  }

  function boot(root) {
    enhance(root);
    registerObserver(root);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var root = document.querySelector(rootSelector);
    if (root) {
      boot(root);
    }
  });

  if (window.Matomo && window.Matomo.on) {
    window.Matomo.on('ScheduledReports.ManageScheduledReport.mounted', function (params) {
      if (params && params.element) {
        boot(params.element);
      }
    });
  }
}());
