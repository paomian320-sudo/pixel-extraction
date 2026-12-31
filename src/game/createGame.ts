import Phaser from 'phaser';
import type { MapDocument } from '@/data/mapCatalog';
import type { EquipmentLoadout } from '@/data/types';
import type { TimeOfDayId } from '@/game/map/timeOfDay';
import { BootScene } from './scenes/BootScene';
import { HideoutScene } from './scenes/HideoutScene';
import { RaidScene } from './scenes/RaidScene';

export function createPhaserGame(
  parent: HTMLElement,
  loadout: EquipmentLoadout,
  ammoLevel = 1,
  ammoName = 'Lv1弹',
  customMapDoc: MapDocument | null = null,
  reserveAmmo = 0,
  godMode = false,
  operatorId = 'default',
  operatorUpgrades: { passive: number; tactical: number; ultimate: number } | null = null,
  timeOfDay: TimeOfDayId = 'noon',
  initialScene: 'RaidScene' | 'HideoutScene' = 'RaidScene'
): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: parent.clientWidth || window.innerWidth,
    height: parent.clientHeight || window.innerHeight,
    backgroundColor: '#181c20',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    physics: {
      default: 'arcade',
      arcade: {
        gravity: { x: 0, y: 0 },
        debug: false,
      },
    },
    scale: {
      mode: Phaser.Scale.RESIZE,
    },
    scene: [BootScene, RaidScene, HideoutScene],
  });

  game.registry.set('initialScene', initialScene);

  game.registry.set('initialLoadout', loadout);
  game.registry.set('initialAmmoLevel', ammoLevel);
  game.registry.set('initialAmmoName', ammoName);
  game.registry.set('customMapDocument', customMapDoc);
  game.registry.set('initialReserveAmmo', reserveAmmo);
  game.registry.set('playtestGodMode', godMode);
  game.registry.set('selectedOperatorId', operatorId);
  game.registry.set('selectedOperatorUpgrades', operatorUpgrades);
  game.registry.set('timeOfDay', timeOfDay);
  return game;
}
