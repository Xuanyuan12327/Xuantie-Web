/**
 * RunMapScreen：分支推进路线选图界面（S19）。
 * 通过 MountRoot 动态挂载至 #ui-root，全部文案通过 i18n t() 获取。
 */
import { t } from '../../i18n';
import type { MapNodeKind, RunMapGraph, RunMapNode } from '../../pve/RunMapGraph';
import { availableNextNodes } from '../../pve/RunMapGraph';
import { mountDynamicScreen, type MountedScreenHandle } from '../core/MountRoot';

const NODE_LABEL_KEY: Record<MapNodeKind, string> = {
  combat: 'pve.combatNode',
  elite: 'pve.eliteNode',
  event: 'pve.eventNode',
  supply: 'pve.supplyNode',
  black_market: 'pve.blackMarketNode',
  treasure: 'pve.treasureNode',
  challenge: 'pve.challengeNode',
  forge: 'pve.forgeNode',
  hidden_elite: 'pve.hiddenEliteNode',
  boss: 'pve.bossNode',
  intermission: 'pve.shopNode',
};

export interface RunMapScreenOptions {
  graph: RunMapGraph;
  shards: number;
  hpRatio: number;
  cardCount?: number;
  onInspectBuild?: () => void;
  onSelectNode: (nodeId: string) => void;
  doc?: Document;
}

export function mountRunMapScreen(opts: RunMapScreenOptions): MountedScreenHandle {
  return mountDynamicScreen(
    'run-map-screen',
    (container) => {
      const doc = container.ownerDocument;
      container.replaceChildren();
      container.className = 'sa-overlay sa-run-map';

      const actGraph = opts.graph.acts[opts.graph.currentAct - 1];
      const nextNodes = new Set(availableNextNodes(opts.graph).map((n) => n.id));
      const nextLayer = availableNextNodes(opts.graph)[0]?.layer ?? 0;

      const header = doc.createElement('div');
      header.className = 'sa-run-header';
      const title = doc.createElement('h2');
      title.textContent = `${t('pve.act', { act: opts.graph.currentAct })} · ${t('pve.choosePath', { layer: nextLayer + 1 })}`;
      const headTools = doc.createElement('div');
      headTools.className = 'sa-header-tools';
      const stats = doc.createElement('div');
      stats.className = 'sa-run-stats';
      stats.textContent = `${t('common.shards')}: ${opts.shards} · ${t('pve.hpRatio', { hp: Math.round(opts.hpRatio * 100) })}`;
      headTools.appendChild(stats);
      if (opts.onInspectBuild) {
        const inspectBtn = doc.createElement('button');
        inspectBtn.type = 'button';
        inspectBtn.className = 'sa-inspect-btn';
        inspectBtn.dataset.action = 'inspect-build';
        inspectBtn.textContent = t('build.inspectBtn', { count: opts.cardCount ?? 0 });
        inspectBtn.addEventListener('click', opts.onInspectBuild);
        headTools.appendChild(inspectBtn);
      }
      header.append(title, headTools);
      container.appendChild(header);

      const grid = doc.createElement('div');
      grid.className = 'sa-run-layers';
      if (actGraph) {
        const layers = [0, 1, 2, 3, 4, 5, 6] as const;
        for (const layer of layers) {
          const nodes: RunMapNode[] = actGraph.nodes.filter((n) => n.layer === layer);
          if (nodes.length === 0) continue;
          const row = doc.createElement('div');
          row.className = 'sa-run-layer';
          row.dataset.layer = String(layer);
          for (const node of nodes) {
            const btn = doc.createElement('button');
            btn.type = 'button';
            btn.className = 'sa-node-btn';
            btn.dataset.nodeId = node.id;
            btn.dataset.nodeKind = node.kind;
            const selectable = nextNodes.has(node.id);
            btn.disabled = !selectable;
            if (node.cleared) btn.dataset.cleared = 'true';
            if (selectable) btn.dataset.selectable = 'true';
            btn.textContent = t(NODE_LABEL_KEY[node.kind]);
            btn.addEventListener('click', () => {
              if (selectable) opts.onSelectNode(node.id);
            });
            row.appendChild(btn);
          }
          grid.appendChild(row);
        }
      }
      container.appendChild(grid);
    },
    opts.doc,
  );
}
