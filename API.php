<?php

namespace Piwik\Plugins\ScheduledReportShare;

use Exception;
use Piwik\Common;
use Piwik\Date;
use Piwik\Piwik;
use Piwik\Plugins\ScheduledReports\API as ScheduledReportsApi;
use Piwik\Plugins\ScheduledReports\Model as ScheduledReportsModel;
use Piwik\Plugins\SegmentEditor\API as SegmentEditorApi;
use Piwik\Plugins\SitesManager\API as SitesManagerApi;
use Piwik\Plugins\UsersManager\API as UsersManagerApi;
use Piwik\ReportRenderer;

class API extends \Piwik\Plugin\API
{
    protected $autoSanitizeInputParams = false;

    public function getAvailableTargets($idSite = null): array
    {
        Piwik::checkUserIsNotAnonymous();

        if (!empty($idSite)) {
            Piwik::checkUserHasViewAccess((int) $idSite);
        } else {
            Piwik::checkUserHasSomeViewAccess();
        }

        $sites = SitesManagerApi::getInstance()->getSitesWithAtLeastViewAccess($limit = false);

        // getUsersLogin() requires admin access — degrade gracefully for non-admins
        // so that the sites dropdown still loads even when the users list is unavailable.
        try {
            $users = UsersManagerApi::getInstance()->getUsersLogin();
        } catch (Exception $e) {
            $users = [];
        }

        return [
            'sites' => array_map(static function (array $site): array {
                return [
                    'idsite' => (int) $site['idsite'],
                    'name' => html_entity_decode((string) $site['name'], ENT_QUOTES, 'UTF-8'),
                ];
            }, $sites),
            'users' => array_values($users),
        ];
    }

    public function exportReportConfiguration($idReport): array
    {
        Piwik::checkUserIsNotAnonymous();

        $report = $this->getAccessibleReport((int) $idReport);

        return [
            'schemaVersion' => 1,
            'exportedAt' => Date::now()->getDatetime(),
            'source' => [
                'idReport' => (int) $report['idreport'],
                'idSite' => (int) $report['idsite'],
                'login' => $report['login'],
            ],
            'report' => $this->normalizeReportForExport($report),
        ];
    }

    public function duplicateReportConfiguration($idReport, $idSites, $targetLogins = ''): array
    {
        Piwik::checkUserIsNotAnonymous();

        $report = $this->getAccessibleReport((int) $idReport);
        $payload = $this->normalizeReportForExport($report);

        return $this->createReportsFromPayload(
            $payload,
            $this->parseCsvIntegers($idSites),
            $this->parseLogins($targetLogins)
        );
    }

    public function importReportConfiguration($reportConfiguration, $idSites = '', $targetLogins = ''): array
    {
        Piwik::checkUserIsNotAnonymous();

        if (is_string($reportConfiguration)) {
            $reportConfiguration = trim($reportConfiguration);
        }

        if (empty($reportConfiguration)) {
            throw new Exception('No report configuration provided.');
        }

        if (strlen($reportConfiguration) > 1048576) {
            throw new Exception('Report configuration payload is too large (max 1 MB).');
        }

        $decoded = json_decode($reportConfiguration, true);
        if (!is_array($decoded)) {
            throw new Exception(Piwik::translate('ScheduledReportShare_InvalidJson') . ' ' . json_last_error_msg());
        }

        if (isset($decoded['value']) && is_array($decoded['value'])) {
            $decoded = $decoded['value'];
        }

        $payload = $decoded['report'] ?? $decoded;
        if (!is_array($payload)) {
            throw new Exception('Invalid report payload. Expected either a top-level "report" object or a raw exported report payload.');
        }

        return $this->createReportsFromPayload(
            $payload,
            $this->parseCsvIntegers($idSites),
            $this->parseLogins($targetLogins)
        );
    }

    private function createReportsFromPayload(array $payload, array $targetSites, array $targetLogins): array
    {
        if (empty($targetSites)) {
            throw new Exception(Piwik::translate('ScheduledReportShare_NoSitesProvided'));
        }

        if (empty($targetLogins)) {
            $targetLogins = [Piwik::getCurrentUserLogin()];
        }

        if (
            count($targetLogins) > 1
            || $targetLogins[0] !== Piwik::getCurrentUserLogin()
        ) {
            Piwik::checkUserHasSuperUserAccess();
        }

        $created = [];
        foreach ($targetSites as $idSite) {
            $this->assertCurrentUserCanCreateForSite($idSite);
            $resolvedSegmentId = $this->resolveSegmentForSite($payload, $idSite);
            $validated = $this->validatePayloadForSite($payload, $idSite, $resolvedSegmentId);

            foreach ($targetLogins as $login) {
                $this->assertUserCanReceiveReport($login, $idSite);
                $createdId = $this->createReportForLogin($login, $idSite, $validated, $resolvedSegmentId);
                $created[] = [
                    'idReport' => $createdId,
                    'idSite' => $idSite,
                    'login' => $login,
                    'description' => $validated['description'],
                ];
            }
        }

        ScheduledReportsApi::$cache = [];

        return [
            'success' => true,
            'created' => $created,
            'count' => count($created),
        ];
    }

    private function getAccessibleReport(int $idReport): array
    {
        $reports = ScheduledReportsApi::getInstance()->getReports(false, false, $idReport);
        $report = reset($reports);

        if (empty($report)) {
            throw new Exception('Requested report could not be found.');
        }

        return $report;
    }

    private function normalizeReportForExport(array $report): array
    {
        $segmentData = null;
        if (!empty($report['idsegment'])) {
            try {
                $segment = SegmentEditorApi::getInstance()->get((int) $report['idsegment']);
                if (!empty($segment)) {
                    $segmentData = [
                        'idSegment' => (int) $segment['idsegment'],
                        'name' => Common::unsanitizeInputValue($segment['name']),
                        'definition' => Common::unsanitizeInputValue($segment['definition']),
                        'enableAllUsers' => !empty($segment['enable_all_users']),
                        'autoArchive' => !empty($segment['auto_archive']),
                    ];
                }
            } catch (Exception $e) {
            }
        }

        return [
            'description' => Common::unsanitizeInputValue($report['description']),
            'period' => $report['period'],
            'hour' => (int) $report['hour'],
            'type' => $report['type'],
            'format' => $report['format'],
            'reports' => array_values($report['reports'] ?? []),
            'parameters' => $report['parameters'] ?? [],
            'periodParam' => $report['period_param'] ?? $report['period'],
            'evolutionPeriodFor' => !empty($report['evolution_graph_within_period']) ? 'each' : 'prev',
            'evolutionPeriodN' => (int) ($report['evolution_graph_period_n'] ?? 0),
            'segment' => $segmentData,
        ];
    }

    private function validatePayloadForSite(array $payload, int $idSite, ?int $resolvedSegmentId): array
    {
        $description = trim((string) ($payload['description'] ?? ''));
        $description = substr($description, 0, 250);
        if ($description === '') {
            throw new Exception('A description is required.');
        }

        $period = (string) ($payload['period'] ?? '');
        $allowedPeriods = ['day', 'week', 'month', 'never'];
        if (!in_array($period, $allowedPeriods, true)) {
            throw new Exception('Invalid report schedule period.');
        }

        $hour = (int) ($payload['hour'] ?? 0);
        if ($hour < 0 || $hour > 23) {
            throw new Exception('Invalid report hour.');
        }

        $reportType = (string) ($payload['type'] ?? '');
        $availableReportTypes = array_keys(ScheduledReportsApi::getReportTypes());
        if (!in_array($reportType, $availableReportTypes, true)) {
            throw new Exception('Invalid report type.');
        }

        $reportFormat = (string) ($payload['format'] ?? '');
        $availableReportFormats = array_keys(ScheduledReportsApi::getReportFormats($reportType));
        if (!in_array($reportFormat, $availableReportFormats, true)) {
            throw new Exception(
                Piwik::translate(
                    'General_ExceptionInvalidReportRendererFormat',
                    [$reportFormat, implode(', ', $availableReportFormats)]
                )
            );
        }

        $availableReports = [];
        foreach (ScheduledReportsApi::getReportMetadata($idSite, $reportType) as $reportMetadata) {
            $availableReports[$reportMetadata['uniqueId']] = true;
        }

        $requestedReports = array_values(array_filter((array) ($payload['reports'] ?? [])));
        if (empty($requestedReports)) {
            throw new Exception('At least one report must be selected.');
        }

        if (!ScheduledReportsApi::allowMultipleReports($reportType)) {
            $requestedReports = array_slice($requestedReports, 0, 1);
        }

        foreach ($requestedReports as $reportId) {
            if (!isset($availableReports[$reportId])) {
                throw new Exception("Report $reportId is unknown or unavailable for site $idSite.");
            }
        }

        $parameters = (array) ($payload['parameters'] ?? []);
        $parameters = $this->sanitizeParametersForType($reportType, $parameters);

        $periodParam = (string) ($payload['periodParam'] ?? $period);
        $allowedPeriodParams = ['day', 'week', 'month', 'year'];
        if (!in_array($periodParam, $allowedPeriodParams, true)) {
            throw new Exception('Invalid report period.');
        }

        $evolutionPeriodFor = (string) ($payload['evolutionPeriodFor'] ?? 'prev');
        if (!in_array($evolutionPeriodFor, ['prev', 'each'], true)) {
            throw new Exception('Invalid evolution period mode.');
        }

        $evolutionPeriodN = (int) ($payload['evolutionPeriodN'] ?? 0);
        if ($evolutionPeriodFor === 'each') {
            $evolutionPeriodN = 0;
        } elseif ($evolutionPeriodN < 0) {
            throw new Exception('Invalid evolution period amount.');
        }

        return [
            'description' => $description,
            'period' => $period,
            'hour' => $hour,
            'type' => $reportType,
            'format' => $reportFormat,
            'reports' => $requestedReports,
            'parameters' => $parameters,
            'periodParam' => $periodParam,
            'evolutionPeriodFor' => $evolutionPeriodFor,
            'evolutionPeriodN' => $evolutionPeriodN,
            'idSegment' => $resolvedSegmentId,
        ];
    }

    private function sanitizeParametersForType(string $reportType, array $parameters): array
    {
        if ($reportType === 'email') {
            $additionalEmails = $parameters['additionalEmails'] ?? [];
            if (!is_array($additionalEmails)) {
                $additionalEmails = [$additionalEmails];
            }
            $additionalEmails = array_values(array_filter(array_map('trim', $additionalEmails)));

            return [
                'emailMe' => !empty($parameters['emailMe']),
                'evolutionGraph' => !empty($parameters['evolutionGraph']),
                'additionalEmails' => $additionalEmails,
                'displayFormat' => (int) ($parameters['displayFormat'] ?? 1),
                'enforceOrder' => !empty($parameters['enforceOrder']),
            ];
        }

        // For unknown report types, discard parameters rather than storing
        // arbitrary user-supplied data. Each report type's own renderer only
        // reads fields it knows about, so an empty array is safe.
        return [];
    }

    private function resolveSegmentForSite(array $payload, int $idSite): ?int
    {
        $segment = $payload['segment'] ?? null;
        if (empty($segment)) {
            return null;
        }

        $definition = trim((string) ($segment['definition'] ?? ''));
        if ($definition === '') {
            return null;
        }

        $allSegments = SegmentEditorApi::getInstance()->getAll($idSite);
        foreach ($allSegments as $existingSegment) {
            if (($existingSegment['definition'] ?? null) === $definition) {
                return (int) $existingSegment['idsegment'];
            }
        }

        if (!empty($segment['idSegment'])) {
            try {
                $existingSegment = SegmentEditorApi::getInstance()->get((int) $segment['idSegment']);
                if (!empty($existingSegment) && (int) $existingSegment['enable_only_idsite'] === $idSite) {
                    return (int) $existingSegment['idsegment'];
                }
            } catch (Exception $e) {
            }
        }

        $name = trim((string) ($segment['name'] ?? 'Imported Scheduled Report Segment'));
        $enabledAllUsers = !empty($segment['enableAllUsers']) && Piwik::hasUserSuperUserAccess();
        $autoArchive = !empty($segment['autoArchive']);

        return SegmentEditorApi::getInstance()->add(
            $name,
            $definition,
            $idSite,
            $autoArchive,
            $enabledAllUsers
        );
    }

    private function createReportForLogin(string $login, int $idSite, array $payload, ?int $idSegment): int
    {
        if ($login === Piwik::getCurrentUserLogin()) {
            return ScheduledReportsApi::getInstance()->addReport(
                $idSite,
                $payload['description'],
                $payload['period'],
                $payload['hour'],
                $payload['type'],
                $payload['format'],
                $payload['reports'],
                $payload['parameters'],
                $idSegment,
                $payload['evolutionPeriodFor'],
                $payload['evolutionPeriodN'] ?: null,
                $payload['periodParam']
            );
        }

        $model = new ScheduledReportsModel();

        return $model->createReport([
            'idsite' => $idSite,
            'login' => $login,
            'description' => $payload['description'],
            'idsegment' => $idSegment,
            'period' => $payload['period'],
            'period_param' => $payload['periodParam'],
            'hour' => $payload['hour'],
            'type' => $payload['type'],
            'format' => $payload['format'],
            'parameters' => json_encode($payload['parameters']),
            'reports' => json_encode($payload['reports']),
            'ts_created' => Date::now()->getDatetime(),
            'deleted' => 0,
            'evolution_graph_within_period' => $payload['evolutionPeriodFor'] === 'each' ? 1 : 0,
            'evolution_graph_period_n' => $payload['evolutionPeriodN'] ?: 0,
        ]);
    }

    private function assertCurrentUserCanCreateForSite(int $idSite): void
    {
        Piwik::checkUserHasViewAccess($idSite);
    }

    private function assertUserCanReceiveReport(string $login, int $idSite): void
    {
        $usersManagerApi = UsersManagerApi::getInstance();
        if (!$usersManagerApi->userExists($login)) {
            throw new Exception('User does not exist: ' . $login);
        }

        $accessEntries = $usersManagerApi->getSitesAccessFromUser($login);
        foreach ($accessEntries as $accessEntry) {
            if ((int) ($accessEntry['site'] ?? 0) === $idSite) {
                return;
            }
        }

        throw new Exception("User $login does not have access to site $idSite.");
    }

    private function parseCsvIntegers($value): array
    {
        $parts = preg_split('/\s*,\s*/', trim((string) $value), -1, PREG_SPLIT_NO_EMPTY);
        $result = [];

        foreach ($parts as $part) {
            if (!ctype_digit((string) $part)) {
                throw new Exception('Site IDs must be comma separated integers.');
            }
            $result[] = (int) $part;
        }

        return array_values(array_unique($result));
    }

    private function parseLogins($value): array
    {
        $parts = preg_split('/\s*,\s*/', trim((string) $value), -1, PREG_SPLIT_NO_EMPTY);
        $result = [];

        foreach ($parts as $part) {
            $login = trim($part);
            if ($login !== '') {
                $result[] = $login;
            }
        }

        return array_values(array_unique($result));
    }
}
