// SPDX-FileCopyrightText: Meta Platforms, Inc. and its affiliates
// SPDX-FileCopyrightText: TNG Technology Consulting GmbH <https://www.tngtech.com>
//
// SPDX-License-Identifier: Apache-2.0
import { act, waitFor } from '@testing-library/react';

import type { Relation } from '../../../../../shared/shared-types';
import { faker } from '../../../../../testing/Faker';
import { pathsToResources } from '../../../../../testing/global-test-helpers';
import {
  expectSelectedTabIs,
  PACKAGES_PANEL,
  selectTab,
} from '../../../../../testing/ui';
import { PopupType } from '../../../../enums/enums';
import { closePopupAndUnsetTargets } from '../../../../state/actions/popup-actions/popup-actions';
import {
  setPendingAttributionNavigation,
  setSelectedAttributionId,
  setSelectedResourceId,
  setTargetSelectedResourceId,
} from '../../../../state/actions/resource-actions/audit-view-simple-actions';
import { openResourceInResourceBrowser } from '../../../../state/actions/resource-actions/navigation-actions';
import { openPopup } from '../../../../state/actions/view-actions/view-actions';
import { getAttributionSelectionPendingResourceId } from '../../../../state/selectors/resource-selectors';
import { getOpenPopups } from '../../../../state/selectors/view-selector';
import { initialAttributionFilters } from '../../../../state/variables/use-filters';
import { getParsedInputFileEnrichedWithTestData } from '../../../../test-helpers/general-test-helpers';
import { renderComponent } from '../../../../test-helpers/render';
import { useAuditAttributionsList } from '../../../../util/use-audit-attributions-list';
import { useSelectedAttributionIsExternal } from '../../../../util/use-selected-attribution';
import {
  PackagesPanel,
  type PackagesPanelChildrenProps,
} from '../PackagesPanel';
import {
  mockAttributions,
  renderPackagesPanel,
  rerenderPackagesPanel,
} from './packages-panel-test-helpers';

vi.mock('../../../../util/use-audit-attributions-list', () => ({
  useAuditAttributionsList: vi.fn(),
}));

vi.mock('../../../../util/use-selected-attribution', () => ({
  useSelectedAttributionIsExternal: vi.fn(),
}));

describe('PackagesPanel navigation and resource selection', () => {
  it('selects the attribution on the selected resource', async () => {
    const resourceAttribution = faker.opossum.packageInfo({
      relation: 'resource',
    });
    const unrelatedAttribution = faker.opossum.packageInfo({
      relation: 'unrelated',
    });
    const { store } = await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [resourceAttribution.id]: resourceAttribution,
        [unrelatedAttribution.id]: unrelatedAttribution,
      }),
    });

    act(() =>
      store.dispatch(
        openResourceInResourceBrowser('/another-resource', 'auto'),
      ),
    );

    await waitFor(() => {
      expect(store.getState().resourceState.selectedAttributionId).toBe(
        resourceAttribution.id,
      );
      expect(
        getAttributionSelectionPendingResourceId(store.getState()),
      ).toBeNull();
    });
  });

  it.each([
    { policy: 'auto', expectedSelectedId: 'attribution-id' },
    { policy: 'preserve', expectedSelectedId: '' },
  ] as const)(
    'resolves delayed selection according to the latest $policy navigation',
    async ({ policy, expectedSelectedId }) => {
      const attribution = faker.opossum.packageInfo({
        id: 'attribution-id',
        relation: 'resource',
      });
      const attributions = { [attribution.id]: attribution };
      const { store, rerender } = await renderPackagesPanel({ attributions });
      mockAttributions({}, {}, true, 'resource', true);

      await act(() =>
        store.dispatch(setSelectedResourceId('/destination', 'auto')),
      );

      expect(getAttributionSelectionPendingResourceId(store.getState())).toBe(
        '/destination',
      );
      expect(store.getState().resourceState.selectedAttributionId).toBe('');

      await act(() =>
        store.dispatch(setSelectedResourceId('/destination', policy)),
      );
      rerenderPackagesPanel(rerender, attributions);

      await waitFor(() => {
        expect(store.getState().resourceState.selectedAttributionId).toBe(
          expectedSelectedId,
        );
        expect(
          getAttributionSelectionPendingResourceId(store.getState()),
        ).toBeNull();
      });
    },
  );

  it('selects an ancestor attribution when the resource has none', async () => {
    const ancestorAttribution = faker.opossum.packageInfo({
      relation: 'parents',
    });
    const { store } = await renderPackagesPanel({
      attributions: { [ancestorAttribution.id]: ancestorAttribution },
    });

    await act(() =>
      store.dispatch(setSelectedResourceId('/destination', 'auto')),
    );

    await waitFor(() => {
      expect(store.getState().resourceState.selectedAttributionId).toBe(
        ancestorAttribution.id,
      );
      expect(
        getAttributionSelectionPendingResourceId(store.getState()),
      ).toBeNull();
    });
  });

  it('resumes automatic selection when remounted with a pending resource', async () => {
    const resourceAttribution = faker.opossum.packageInfo({
      relation: 'resource',
    });
    const resource = '/pending-resource';
    const { store } = await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [resourceAttribution.id]: resourceAttribution,
      }),
      actions: [setSelectedResourceId(resource, 'auto')],
    });

    await waitFor(() => {
      expect(store.getState().resourceState.selectedAttributionId).toBe(
        resourceAttribution.id,
      );
      expect(
        getAttributionSelectionPendingResourceId(store.getState()),
      ).toBeNull();
    });
  });

  it('completes pending selection for an empty resource', async () => {
    const resource = '/empty-resource';
    const { store } = await renderPackagesPanel({
      attributions: {},
      actions: [setSelectedResourceId(resource, 'auto')],
    });

    await waitFor(() => {
      expect(
        getAttributionSelectionPendingResourceId(store.getState()),
      ).toBeNull();
    });
  });

  it('preserves an explicit report target and completes its resource selection', async () => {
    const firstAttribution = faker.opossum.packageInfo({
      relation: 'resource',
    });
    const target = faker.opossum.packageInfo({ relation: 'resource' });
    const resource = '/report-resource';
    const { store } = await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [firstAttribution.id]: firstAttribution,
        [target.id]: target,
      }),
      actions: [
        setSelectedResourceId(resource, 'auto'),
        setSelectedAttributionId(target.id),
        setPendingAttributionNavigation({
          attributionUuid: target.id,
          fallbackResourcePath: '/',
        }),
      ],
    });

    await waitFor(() => {
      expect(store.getState().resourceState.selectedAttributionId).toBe(
        target.id,
      );
      expect(
        store.getState().resourceState.pendingAttributionNavigation,
      ).toBeNull();
      expect(
        getAttributionSelectionPendingResourceId(store.getState()),
      ).toBeNull();
    });
  });

  it('does not auto-select an unrelated attribution after resource navigation', async () => {
    const unrelatedAttribution = faker.opossum.packageInfo({
      relation: 'unrelated',
    });
    const { store } = await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [unrelatedAttribution.id]: unrelatedAttribution,
      }),
      visibleAttributions: {},
    });

    await act(() =>
      store.dispatch(setSelectedResourceId('/another-resource', 'auto')),
    );

    await waitFor(() => {
      expect(store.getState().resourceState.selectedAttributionId).toBe('');
    });
  });

  it('preserves the selected attribution during linked resource navigation', async () => {
    const firstAttribution = faker.opossum.packageInfo({
      relation: 'resource',
    });
    const selectedAttribution = faker.opossum.packageInfo({
      relation: 'resource',
    });
    const { store } = await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [firstAttribution.id]: firstAttribution,
        [selectedAttribution.id]: selectedAttribution,
      }),
      actions: [setSelectedAttributionId(selectedAttribution.id)],
    });

    act(() =>
      store.dispatch(
        openResourceInResourceBrowser('/linked-resource', 'preserve'),
      ),
    );

    await waitFor(() => {
      expect(store.getState().resourceState.selectedResourceId).toBe(
        '/linked-resource',
      );
      expect(store.getState().resourceState.selectedAttributionId).toBe(
        selectedAttribution.id,
      );
      expect(
        getAttributionSelectionPendingResourceId(store.getState()),
      ).toBeNull();
    });

    act(() =>
      store.dispatch(
        openResourceInResourceBrowser('/ordinary-resource', 'auto'),
      ),
    );

    await waitFor(() => {
      expect(store.getState().resourceState.attributionSelectionPolicy).toBe(
        'auto',
      );
      expect(store.getState().resourceState.selectedAttributionId).toBe(
        firstAttribution.id,
      );
    });
  });

  it('uses a cached selected attribution relation during preserved navigation', async () => {
    const firstAttribution = faker.opossum.packageInfo({
      relation: 'resource',
    });
    const selectedAttribution = faker.opossum.packageInfo({
      relation: 'children',
    });
    const attributions = faker.opossum.attributions({
      [firstAttribution.id]: firstAttribution,
      [selectedAttribution.id]: selectedAttribution,
    });
    let activeRelation: Relation = 'resource';
    const captureRelation = ({
      activeRelation: relation,
    }: PackagesPanelChildrenProps) => {
      activeRelation = relation;
      return null;
    };
    const { store } = await renderPackagesPanel({
      attributions,
      visibleAttributions: {},
      navigationRelation: 'children',
      children: captureRelation,
      actions: [
        setSelectedAttributionId(selectedAttribution.id),
        setSelectedResourceId('/origin', 'preserve'),
      ],
    });

    act(() =>
      store.dispatch(
        openResourceInResourceBrowser('/cached-destination', 'preserve'),
      ),
    );

    await waitFor(() => {
      expect(activeRelation).toBe('children');
      expect(store.getState().resourceState.selectedAttributionId).toBe(
        selectedAttribution.id,
      );
    });
  });

  it('starts preserved navigation on resource and follows a later selected relation', async () => {
    const firstAttribution = faker.opossum.packageInfo({
      relation: 'resource',
    });
    const selectedAttribution = faker.opossum.packageInfo({
      relation: 'children',
    });
    const attributions = faker.opossum.attributions({
      [firstAttribution.id]: firstAttribution,
      [selectedAttribution.id]: selectedAttribution,
    });
    let activeRelation: Relation = 'resource';
    const captureRelation = ({
      activeRelation: relation,
    }: PackagesPanelChildrenProps) => {
      activeRelation = relation;
      return null;
    };
    const makePanel = () => (
      <PackagesPanel
        external={false}
        filterOptions={[]}
        renderActions={() => null}
        testId={'packages-panel'}
        useAttributionFilters={() => [initialAttributionFilters, vi.fn()]}
      >
        {captureRelation}
      </PackagesPanel>
    );
    mockAttributions(attributions);
    vi.mocked(useSelectedAttributionIsExternal).mockReturnValue(false);
    const { rerender, store } = await renderComponent(makePanel(), {
      actions: [
        setSelectedAttributionId(selectedAttribution.id),
        setSelectedResourceId('/origin', 'preserve'),
      ],
    });

    act(() =>
      store.dispatch(
        openResourceInResourceBrowser('/arriving-destination', 'preserve'),
      ),
    );
    await waitFor(() => expect(activeRelation).toBe('resource'));

    mockAttributions(attributions, {}, true, 'children');
    rerender(makePanel());

    await waitFor(() => expect(activeRelation).toBe('children'));
  });

  it('keeps a deliberate signal tab through data refreshes and resets on identity changes', async () => {
    const selectedSignal = faker.opossum.packageInfo({ relation: 'children' });
    const nextSignal = faker.opossum.packageInfo({ relation: 'parents' });
    const resourceSignal = faker.opossum.packageInfo({ relation: 'resource' });
    const initialAttributions = faker.opossum.attributions({
      [selectedSignal.id]: selectedSignal,
      [resourceSignal.id]: resourceSignal,
    });
    const { rerender, store } = await renderPackagesPanel({
      attributions: initialAttributions,
      visibleAttributions: {},
      navigationRelation: 'children',
      external: true,
      actions: [setSelectedAttributionId(selectedSignal.id)],
    });
    await expectSelectedTabIs(PACKAGES_PANEL, 'children');
    await selectTab(PACKAGES_PANEL, 'resource');

    const refreshedAttributions = faker.opossum.attributions({
      [selectedSignal.id]: selectedSignal,
      [nextSignal.id]: nextSignal,
      [resourceSignal.id]: resourceSignal,
    });
    rerenderPackagesPanel(rerender, refreshedAttributions, {
      external: true,
      visibleAttributions: {},
      navigationRelation: 'children',
    });
    await expectSelectedTabIs(PACKAGES_PANEL, 'resource');

    await act(() =>
      store.dispatch(setSelectedResourceId('/next-resource', 'auto')),
    );
    rerenderPackagesPanel(rerender, refreshedAttributions, {
      external: true,
      visibleAttributions: {},
      navigationRelation: 'children',
    });
    await expectSelectedTabIs(PACKAGES_PANEL, 'children');

    rerenderPackagesPanel(rerender, refreshedAttributions, {
      external: true,
      visibleAttributions: {},
      navigationRelation: 'parents',
    });
    await act(() => store.dispatch(setSelectedAttributionId(nextSignal.id)));
    await expectSelectedTabIs(PACKAGES_PANEL, 'parents');
  });

  it('reveals after delayed destination data and again after an unavailable destination', async () => {
    const selectedSignal = faker.opossum.packageInfo({ relation: 'children' });
    const resourceSignal = faker.opossum.packageInfo({ relation: 'resource' });
    let destinationDataAvailable = false;
    vi.mocked(useSelectedAttributionIsExternal).mockReturnValue(true);
    vi.mocked(useAuditAttributionsList).mockImplementation(
      ({ criteria, relation }) => {
        const isUnavailable =
          criteria.resourcePathForRelationships === '/unavailable';
        const hasSelectedSignal =
          criteria.resourcePathForRelationships === '/destination' &&
          destinationDataAvailable;
        const attributions = faker.opossum.attributions({
          ...(hasSelectedSignal ? { [selectedSignal.id]: selectedSignal } : {}),
          [resourceSignal.id]: resourceSignal,
        });
        const relationCounts = {
          resource: { visibleCount: 1, editableCount: 1 },
          ...(hasSelectedSignal
            ? { children: { visibleCount: 1, editableCount: 1 } }
            : {}),
        };
        const navigationAttributions = hasSelectedSignal
          ? { [selectedSignal.id]: selectedSignal }
          : {};

        return {
          attributions: Object.fromEntries(
            Object.entries(attributions).filter(
              ([, attribution]) => attribution.relation === relation,
            ),
          ),
          loading: false,
          relationCounts: isUnavailable
            ? { resource: relationCounts.resource }
            : relationCounts,
          isError: false,
          isSuccess: true,
          hasNextPage: false,
          isFetching: false,
          isFetchingNextPage: false,
          fetchNextPage: vi.fn(() => Promise.resolve()),
          nextPageError: null,
          resultSetKey: `${criteria.resourcePathForRelationships}:${relation}`,
          targetIndex: undefined,
          navigationLoading: false,
          navigationFetching: false,
          navigationIsError: false,
          navigationIsSuccess: true,
          navigationResult: hasSelectedSignal
            ? {
                found: true,
                targetRelation: 'children',
                prefix: {
                  attributions: navigationAttributions,
                  offset: 0,
                  limit: 200,
                  hasNextPage: false,
                },
              }
            : undefined,
          navigationAttributions,
          navigationRelation: hasSelectedSignal ? 'children' : null,
        };
      },
    );
    const renderExternalPanel = () => (
      <PackagesPanel
        external
        filterOptions={[]}
        renderActions={() => null}
        testId={'packages-panel'}
        useAttributionFilters={() => [initialAttributionFilters, vi.fn()]}
      >
        {() => null}
      </PackagesPanel>
    );
    const { rerender, store } = await renderComponent(renderExternalPanel(), {
      actions: [
        setSelectedAttributionId(selectedSignal.id),
        setSelectedResourceId('/', 'preserve'),
      ],
    });

    await act(() =>
      store.dispatch(setSelectedResourceId('/destination', 'preserve')),
    );
    await expectSelectedTabIs(PACKAGES_PANEL, 'resource');

    destinationDataAvailable = true;
    rerender(renderExternalPanel());
    await expectSelectedTabIs(PACKAGES_PANEL, 'children');

    await act(() =>
      store.dispatch(setSelectedResourceId('/unavailable', 'preserve')),
    );
    await expectSelectedTabIs(PACKAGES_PANEL, 'resource');

    await act(() =>
      store.dispatch(setSelectedResourceId('/destination', 'preserve')),
    );
    await expectSelectedTabIs(PACKAGES_PANEL, 'children');
  });

  it('does not auto-select when a resource navigation is cancelled', async () => {
    const selectedAttribution = faker.opossum.packageInfo({
      relation: 'unrelated',
    });
    const resourceAttribution = faker.opossum.packageInfo({
      relation: 'resource',
    });
    const { store } = await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [selectedAttribution.id]: selectedAttribution,
        [resourceAttribution.id]: resourceAttribution,
      }),
      scopeByRelation: false,
      actions: [
        openPopup(PopupType.NotSavedPopup),
        setSelectedAttributionId(selectedAttribution.id),
        setTargetSelectedResourceId('/cancelled-resource'),
      ],
    });

    act(() =>
      store.dispatch(
        closePopupAndUnsetTargets(getOpenPopups(store.getState()).at(-1)!.id),
      ),
    );

    expect(store.getState().resourceState.selectedAttributionId).toBe(
      selectedAttribution.id,
    );
  });

  it('selects the first visible manual attribution when the selection is filtered out', async () => {
    const selectedAttribution = faker.opossum.packageInfo();
    const replacementAttribution = faker.opossum.packageInfo();
    const { store } = await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [replacementAttribution.id]: replacementAttribution,
      }),
      actions: [setSelectedAttributionId(selectedAttribution.id)],
    });

    await waitFor(() => {
      expect(store.getState().resourceState.selectedAttributionId).toBe(
        replacementAttribution.id,
      );
    });
  });

  it('keeps a selected attribution that matches outside the loaded page', async () => {
    const selectedAttribution = faker.opossum.packageInfo({
      relation: 'resource',
    });
    const loadedAttribution = faker.opossum.packageInfo({
      relation: 'resource',
    });
    const resource = faker.opossum.filePath(faker.opossum.resourceName());
    const { store } = await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [loadedAttribution.id]: loadedAttribution,
        [selectedAttribution.id]: selectedAttribution,
      }),
      visibleAttributions: faker.opossum.attributions({
        [loadedAttribution.id]: loadedAttribution,
      }),
      actions: [setSelectedAttributionId(selectedAttribution.id)],
      data: {
        ...getParsedInputFileEnrichedWithTestData({
          manualAttributions: faker.opossum.attributions({
            [selectedAttribution.id]: selectedAttribution,
          }),
          resourcesToManualAttributions: faker.opossum.resourcesToAttributions({
            [resource]: [selectedAttribution.id],
          }),
          resources: pathsToResources([resource]),
        }),
      },
    });

    await waitFor(() => {
      expect(store.getState().resourceState.selectedAttributionId).toBe(
        selectedAttribution.id,
      );
    });
  }, 15_000);

  it('retries a report navigation at the root resource when needed', async () => {
    const selectedAttribution = faker.opossum.packageInfo({
      relation: 'children',
    });
    const resource = faker.opossum.filePath(faker.opossum.resourceName());
    vi.mocked(useSelectedAttributionIsExternal).mockReturnValue(false);
    vi.mocked(useAuditAttributionsList).mockImplementation((params) => {
      const isRoot = params.criteria.resourcePathForRelationships === '/';
      return {
        attributions: isRoot
          ? { [selectedAttribution.id]: selectedAttribution }
          : {},
        loading: false,
        relation: params.relation,
        relationCounts: isRoot
          ? { children: { visibleCount: 1, editableCount: 1 } }
          : {},
        isError: false,
        isSuccess: true,
        hasNextPage: false,
        isFetching: false,
        isFetchingNextPage: false,
        fetchNextPage: vi.fn(() => Promise.resolve()),
        nextPageError: null,
        resultSetKey: isRoot ? 'root' : 'resource',
        targetIndex: undefined,
        navigationLoading: false,
        navigationFetching: false,
        navigationIsError: false,
        navigationIsSuccess: !isRoot,
        navigationResult: isRoot
          ? undefined
          : {
              found: false,
            },
        navigationAttributions: isRoot ? {} : {},
        navigationRelation: isRoot ? null : null,
      };
    });

    const { store } = await renderComponent(
      <PackagesPanel
        external={false}
        filterOptions={[]}
        renderActions={() => null}
        useAttributionFilters={() => [initialAttributionFilters, vi.fn()]}
      >
        {() => null}
      </PackagesPanel>,
      {
        actions: [
          setSelectedResourceId(resource, 'auto'),
          setSelectedAttributionId(selectedAttribution.id),
          setPendingAttributionNavigation({
            attributionUuid: selectedAttribution.id,
            fallbackResourcePath: '/',
          }),
        ],
        data: getParsedInputFileEnrichedWithTestData({
          manualAttributions: faker.opossum.attributions({
            [selectedAttribution.id]: selectedAttribution,
          }),
          resourcesToManualAttributions: faker.opossum.resourcesToAttributions({
            [resource]: [selectedAttribution.id],
          }),
          resources: pathsToResources([resource]),
        }),
      },
    );

    await waitFor(() => {
      expect(store.getState().resourceState.selectedResourceId).toBe('/');
      expect(store.getState().resourceState.selectedAttributionId).toBe(
        selectedAttribution.id,
      );
      expect(store.getState().resourceState.pendingAttributionNavigation).toBe(
        null,
      );
      expect(
        store.getState().resourceState.attributionSelectionPendingResourceId,
      ).toBe(null);
    });
  }, 15_000);
});
