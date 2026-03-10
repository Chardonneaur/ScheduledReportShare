<?php

namespace Piwik\Plugins\ScheduledReportShare;

use Piwik\Common;
use Piwik\Piwik;
use Piwik\Plugin;

class ScheduledReportShare extends Plugin
{
    public function registerEvents(): array
    {
        return [
            'AssetManager.getJavaScriptFiles' => 'getJsFiles',
            'AssetManager.getStylesheetFiles' => 'getStylesheetFiles',
            'Translate.getClientSideTranslationKeys' => 'getClientSideTranslationKeys',
        ];
    }

    public function getJsFiles(array &$jsFiles): void
    {
        $jsFiles[] = 'plugins/ScheduledReportShare/javascripts/share.js';
    }

    public function getStylesheetFiles(array &$stylesheets): void
    {
        $stylesheets[] = 'plugins/ScheduledReportShare/stylesheets/share.less';
    }

    public function getClientSideTranslationKeys(array &$translationKeys): void
    {
        $translationKeys[] = 'ScheduledReportShare_Export';
        $translationKeys[] = 'ScheduledReportShare_Import';
        $translationKeys[] = 'ScheduledReportShare_Duplicate';
        $translationKeys[] = 'ScheduledReportShare_ImportPrompt';
        $translationKeys[] = 'ScheduledReportShare_TargetSitesPrompt';
        $translationKeys[] = 'ScheduledReportShare_TargetLoginsPrompt';
        $translationKeys[] = 'ScheduledReportShare_ExportSuccess';
        $translationKeys[] = 'ScheduledReportShare_ImportSuccess';
        $translationKeys[] = 'ScheduledReportShare_DuplicateSuccess';
        $translationKeys[] = 'ScheduledReportShare_InvalidJson';
        $translationKeys[] = 'ScheduledReportShare_OnlySuperUserCanTargetOtherUsers';
        $translationKeys[] = 'ScheduledReportShare_NoSitesProvided';
        $translationKeys[] = 'ScheduledReportShare_DownloadFileNamePrefix';
    }
}
