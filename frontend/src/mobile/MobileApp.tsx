import React from 'react';
import { BottomNav } from './components/BottomNav';
import { SettingsModal } from './components/SettingsModal';
import { TopBar } from './components/TopBar';
import { UpdateBanner } from './components/UpdateBanner';
import { useMobileOptimizer } from './hooks/useMobileOptimizer';
import { BuildTab } from './tabs/BuildTab';
import { ChecklistTab } from './tabs/ChecklistTab';
import { CompareTab } from './tabs/CompareTab';
import { FilterTab } from './tabs/FilterTab';

export const MobileApp: React.FC = () => {
  const opt = useMobileOptimizer();

  const filterRuleCount =
    opt.filter.includedModIds.length +
    opt.filter.excludedModIds.length +
    opt.ownedCompatibleCount;

  const updateBannerVisible =
    !opt.bannerDismissed &&
    (opt.updateStatus.kind === 'available' ||
      opt.updateStatus.kind === 'downloading' ||
      opt.updateStatus.kind === 'installing' ||
      opt.updateStatus.kind === 'permission-needed');

  return (
    <div className="m-shell">
      <TopBar
        gameMode={opt.gameMode}
        onChangeGameMode={opt.handleChangeGameMode}
        cacheTimestamp={opt.cacheTimestamp}
        loadingData={opt.loadingData}
        refreshing={opt.refreshing}
        onForceRefresh={opt.handleForceRefresh}
        onOpenSettings={() => opt.setSettingsOpen(true)}
        hasUpdate={opt.hasUpdate}
      />

      <main className={`m-main${updateBannerVisible ? ' has-update-banner' : ''}`}>
        {opt.activeTab === 'build' && (
          <BuildTab
            guns={opt.guns}
            selectedGunId={opt.selectedGunId}
            onSelectGun={opt.handleSelectGun}
            loadingData={opt.loadingData}
            dataError={opt.dataError}
            onRetryData={opt.handleRetryData}
            params={opt.params}
            onSelectPreset={opt.handleSelectPreset}
            onPatchParams={opt.handlePatchParams}
            solving={opt.solving}
            cancelling={opt.cancellingSolve}
            onSolve={() => {
              void opt.handleSolve();
            }}
            onCancelSolve={opt.handleCancelSolve}
            lastOptimizeResponse={opt.lastOptimizeResponse}
            activeBuild={opt.activeBuild}
            solveError={opt.solveError}
            diagnosis={opt.diagnosis}
            onApplyRelaxation={opt.handleApplyRelaxation}
            onJumpToChecklist={() => opt.setActiveTab('checklist')}
            includedCount={opt.filter.includedModIds.length}
            excludedCount={opt.filter.excludedModIds.length}
            ownedCompatibleCount={opt.ownedCompatibleCount}
            onOpenFilterTab={() => opt.setActiveTab('filter')}
          />
        )}

        {opt.activeTab === 'filter' && (
          <FilterTab
            selectedGun={opt.selectedGun}
            availableMods={opt.availableMods}
            modCompat={opt.modCompat}
            loadingMods={opt.loadingMods}
            filter={opt.filter}
            onSetTraderLevel={opt.handleSetTraderLevel}
            onSetAllTraders={opt.handleSetAllTraders}
            onPatchFilter={opt.handlePatchFilter}
            onToggleIncludeMod={opt.handleToggleIncludeMod}
            onToggleExcludeMod={opt.handleToggleExcludeMod}
            onToggleOwnedMod={opt.handleToggleOwnedMod}
            onClearModRules={opt.handleClearModRules}
            onClearCurrentGunOwnedMods={opt.handleClearCurrentGunOwnedMods}
          />
        )}

        {opt.activeTab === 'checklist' && (
          <ChecklistTab
            activeBuild={opt.activeBuild}
            checkedKeys={opt.checkedKeys}
            onToggleChecked={opt.handleToggleChecked}
            onResetChecked={opt.handleResetChecked}
            onGoToBuild={() => opt.setActiveTab('build')}
          />
        )}

        {opt.activeTab === 'compare' && (
          <CompareTab
            selectedGun={opt.selectedGun}
            exploreIgnore={opt.exploreIgnore}
            onChangeIgnore={opt.setExploreIgnore}
            exploreSteps={opt.exploreSteps}
            onChangeSteps={opt.setExploreSteps}
            exploring={opt.exploring}
            cancelling={opt.cancellingExplore}
            exploreProgress={opt.exploreProgress}
            exploreResult={opt.exploreResult}
            exploreError={opt.exploreError}
            onRunExplore={() => {
              void opt.handleRunExplore();
            }}
            onCancelExplore={opt.handleCancelExplore}
            onAdoptPointToChecklist={opt.handleAdoptPointToChecklist}
          />
        )}
      </main>

      <UpdateBanner
        status={opt.updateStatus}
        dismissed={opt.bannerDismissed}
        onDismiss={() => opt.setBannerDismissed(true)}
        onStartUpdate={() => {
          void opt.handleStartUpdate();
        }}
        onRetryInstall={() => {
          void opt.handleRetryInstall();
        }}
      />

      <BottomNav
        activeTab={opt.activeTab}
        onSelectTab={opt.setActiveTab}
        filterRuleCount={filterRuleCount}
        checklistChecked={opt.checkedKeys.size}
        checklistTotal={opt.checklistTotal}
      />

      <SettingsModal
        open={opt.settingsOpen}
        onClose={() => opt.setSettingsOpen(false)}
        appVersion={opt.appVersion}
        configuredRepo={opt.configuredRepo}
        mirrorPrefix={opt.mirrorPrefix}
        onSaveMirrorPrefix={opt.handleSaveMirrorPrefix}
        updateStatus={opt.updateStatus}
        onManualCheckUpdate={() => {
          void opt.handleManualCheckUpdate();
        }}
        onStartUpdate={() => {
          void opt.handleStartUpdate();
        }}
        onRetryInstall={() => {
          void opt.handleRetryInstall();
        }}
      />
    </div>
  );
};
