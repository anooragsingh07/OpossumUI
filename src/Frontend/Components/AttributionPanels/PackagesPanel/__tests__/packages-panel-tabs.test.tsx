// SPDX-FileCopyrightText: Meta Platforms, Inc. and its affiliates
// SPDX-FileCopyrightText: TNG Technology Consulting GmbH <https://www.tngtech.com>
//
// SPDX-License-Identifier: Apache-2.0
import { notifyManager, useQuery } from '@tanstack/react-query';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type Ref, useImperativeHandle } from 'react';
import type { VirtuosoHandle } from 'react-virtuoso';

import { text } from '../../../../../shared/text';
import { faker } from '../../../../../testing/Faker';
import {
  expectSelectedTabIs,
  expectTabsNotShown,
  expectTabsShown,
  PACKAGES_PANEL,
  selectTab,
} from '../../../../../testing/ui';
import {
  setSelectedAttributionId,
  setSelectedResourceId,
} from '../../../../state/actions/resource-actions/audit-view-simple-actions';
import { initialAttributionFilters } from '../../../../state/variables/use-filters';
import { renderComponent } from '../../../../test-helpers/render';
import { useAttributionSaveReveal } from '../../../../util/use-attribution-save-reveal';
import { useAuditAttributionsList } from '../../../../util/use-audit-attributions-list';
import { useSelectedAttributionIsExternal } from '../../../../util/use-selected-attribution';
import { useVirtuosoRefs } from '../../../../util/use-virtuoso-refs';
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

describe('PackagesPanel tabs', () => {
  it('shows tabs corresponding to available attributions', async () => {
    const packageInfo1 = faker.opossum.packageInfo({ relation: 'resource' });
    const packageInfo2 = faker.opossum.packageInfo({ relation: 'resource' });
    const packageInfo3 = faker.opossum.packageInfo({ relation: 'unrelated' });
    await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [packageInfo1.id]: packageInfo1,
        [packageInfo2.id]: packageInfo2,
        [packageInfo3.id]: packageInfo3,
      }),
    });

    await expectTabsShown(PACKAGES_PANEL, ['resource', 'unrelated']);
    await expectTabsNotShown(PACKAGES_PANEL, ['children']);
    await expectSelectedTabIs(PACKAGES_PANEL, 'resource');
  });

  it('switches tabs', async () => {
    const packageInfo1 = faker.opossum.packageInfo({ relation: 'resource' });
    const packageInfo2 = faker.opossum.packageInfo({ relation: 'resource' });
    const packageInfo3 = faker.opossum.packageInfo({ relation: 'unrelated' });
    await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [packageInfo1.id]: packageInfo1,
        [packageInfo2.id]: packageInfo2,
        [packageInfo3.id]: packageInfo3,
      }),
    });

    await selectTab(PACKAGES_PANEL, 'unrelated');

    await expectSelectedTabIs(PACKAGES_PANEL, 'unrelated');
  });

  it('selects the first available tab after a resource change', async () => {
    const packageInfo1 = faker.opossum.packageInfo({ relation: 'resource' });
    const packageInfo2 = faker.opossum.packageInfo({ relation: 'unrelated' });
    const { store } = await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [packageInfo1.id]: packageInfo1,
        [packageInfo2.id]: packageInfo2,
      }),
    });

    await selectTab(PACKAGES_PANEL, 'unrelated');
    await act(() =>
      store.dispatch(setSelectedResourceId('/next-resource', 'auto')),
    );

    await expectSelectedTabIs(PACKAGES_PANEL, 'resource');
  });

  it('sets active tab to the one containing the selected attribution', async () => {
    const packageInfo1 = faker.opossum.packageInfo({ relation: 'resource' });
    const packageInfo2 = faker.opossum.packageInfo({ relation: 'resource' });
    const packageInfo3 = faker.opossum.packageInfo({ relation: 'unrelated' });
    await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [packageInfo1.id]: packageInfo1,
        [packageInfo2.id]: packageInfo2,
        [packageInfo3.id]: packageInfo3,
      }),
      scopeByRelation: false,
      actions: [setSelectedAttributionId(packageInfo3.id)],
    });

    await expectSelectedTabIs(PACKAGES_PANEL, 'unrelated');
  });

  it('resets active tab when active relation no longer available', async () => {
    const packageInfo1 = faker.opossum.packageInfo({ relation: 'resource' });
    const packageInfo2 = faker.opossum.packageInfo({ relation: 'resource' });
    const packageInfo3 = faker.opossum.packageInfo({ relation: 'unrelated' });
    const { rerender } = await renderPackagesPanel({
      attributions: faker.opossum.attributions({
        [packageInfo1.id]: packageInfo1,
        [packageInfo2.id]: packageInfo2,
        [packageInfo3.id]: packageInfo3,
      }),
      scopeByRelation: false,
      actions: [setSelectedAttributionId(packageInfo3.id)],
    });

    expect(
      screen.getByRole('tab', { name: new RegExp(text.relations.resource) }),
    ).toHaveAttribute('aria-selected', 'false');

    rerenderPackagesPanel(
      rerender,
      faker.opossum.attributions({
        [packageInfo1.id]: packageInfo1,
        [packageInfo2.id]: packageInfo2,
      }),
    );

    await expectSelectedTabIs(PACKAGES_PANEL, 'resource');
  });

  it('renders no tabs when there are no attributions', async () => {
    await renderPackagesPanel({ attributions: {} });

    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });
});

test('reveals the refreshed index when query notifications are delayed until after save completion', async () => {
  const selected = faker.opossum.packageInfo({ relation: 'resource' });
  const other = faker.opossum.packageInfo({ relation: 'resource' });
  const before = { [selected.id]: selected, [other.id]: other };
  const after = { [other.id]: other, [selected.id]: selected };
  const scrollIntoView = vi.fn();
  const notifications: Array<() => void> = [];
  const queryKey = ['delayed-attribution-order', before];
  mockAttributions(before);
  const mockList = vi.mocked(useAuditAttributionsList).getMockImplementation()!;
  vi.mocked(useAuditAttributionsList).mockImplementation((params) => {
    const query = useQuery({
      queryKey,
      queryFn: () => before,
      initialData: before,
      staleTime: Infinity,
      structuralSharing: false,
    });
    return { ...mockList(params), attributions: query.data };
  });
  vi.mocked(useSelectedAttributionIsExternal).mockReturnValue(false);

  function Rows({
    activeAttributionIds,
    selectedAttributionId,
    selectionRevealKey,
  }: PackagesPanelChildrenProps) {
    const { ref } = useVirtuosoRefs({
      data: activeAttributionIds?.map((id) => ({ id })),
      selectedId: selectedAttributionId,
      selectionRevealKey,
    });
    return <Handle ref={ref} />;
  }
  function Handle({ ref }: { ref: Ref<VirtuosoHandle> }) {
    useImperativeHandle(
      ref,
      () => ({ scrollIntoView }) as unknown as VirtuosoHandle,
    );
    return null;
  }
  function Save() {
    const { publishSaveCompletion } = useAttributionSaveReveal();
    return (
      <button
        onClick={() =>
          publishSaveCompletion(
            { status: 'unchanged' },
            selected.id,
            '/selected',
          )
        }
      >
        Complete save
      </button>
    );
  }
  const { queryClient } = await renderComponent(
    <>
      <Save />
      <PackagesPanel
        external={false}
        filterOptions={[]}
        renderActions={() => null}
        useAttributionFilters={() => [initialAttributionFilters, vi.fn()]}
      >
        {(props) => <Rows {...props} />}
      </PackagesPanel>
    </>,
    {
      actions: [
        setSelectedResourceId('/selected', 'auto'),
        setSelectedAttributionId(selected.id),
      ],
    },
  );
  scrollIntoView.mockClear();
  notifyManager.setScheduler((callback) => notifications.push(callback));
  try {
    await act(() => queryClient.setQueryData(queryKey, after));
    expect(notifications.length).toBeGreaterThan(0);
    expect(scrollIntoView).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole('button', { name: 'Complete save' }),
    );
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ index: 1 }),
    );
    act(() => {
      notifications.splice(0).forEach((callback) => callback());
    });
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  } finally {
    notifyManager.setScheduler((callback) => setTimeout(callback, 0));
  }
});
