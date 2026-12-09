/**
 * @file The system-specific Item entity, containing logic for operating on all available Item types.
 */
import OSE from "../config";
import skipRollDialogCheck from "../helpers-behaviour";
import OseDice from "../helpers-dice";
import { getRollMode } from "../helpers-message-mode";
import OseTags from "../helpers-tags";
import type OseDataModelClass from "./data-model-class";
import type OseDataModelRace from "./data-model-race";
import type { ITEM_DATA_MODELS } from "./data-models";
import type { DisplayTag, ItemTag } from "./item-types";

/** The Item subtypes this system registers. */
type OseItemType = keyof typeof ITEM_DATA_MODELS;

/**
 * The union of every registered item's system data.
 *
 * Methods below switch on `this.type` before reading subtype-specific fields,
 * but TypeScript cannot narrow `this.system` from `this.type` — `this` is not a
 * discriminated union — so those reads assert the shape the switch guarantees.
 */
// Class and race items never reach the inventory code paths below.
// biome-ignore lint/suspicious/noExplicitAny: the union is read field-by-field after a type switch
type AnyItemSystem = Exclude<Item["system"], OseDataModelClass | OseDataModelRace> & Record<string, any>;

/**
 * The owning Actor, as this file needs it. The actor entity is still JavaScript
 * and its data models are not registered with fvtt-types, so members like
 * `targetAttack` and `rollSave` are not yet visible on Foundry's `Actor`.
 */
// biome-ignore lint/suspicious/noExplicitAny: until the actor entity is TypeScript
type OwningActor = Actor & Record<string, any>;

/**
 * Override and extend the basic :class:`Item` implementation
 */
export default class OseItem extends Item {
  // Replacing default image */
  static get defaultIcons(): Record<OseItemType, string> {
    return {
      spell: `${OSE.assetsPath}/default/spell.png`,
      ability: `${OSE.assetsPath}/default/ability.png`,
      armor: `${OSE.assetsPath}/default/armor.png`,
      weapon: `${OSE.assetsPath}/default/weapon.png`,
      item: `${OSE.assetsPath}/default/item.png`,
      container: `${OSE.assetsPath}/default/bag.png`,
      class: "icons/sundries/books/book-red-exclamation.webp",
      race: "icons/environment/people/group.webp",
    };
  }

  /**
   * Extract a numeric magic bonus from an ammunition item (either from `system.bonus`
   * or a signed token like `+1`, `+2`, `-1` in the item's name).
   */
  // biome-ignore lint/suspicious/noExplicitAny: accepts Item or plain mock object
  static extractAmmoBonus(ammoItem: any): number {
    const sysBonus = Number(ammoItem?.system?.bonus);
    if (Number.isFinite(sysBonus) && sysBonus !== 0) {
      return sysBonus;
    }
    const name = String(ammoItem?.name ?? "");
    const match = /(?:^|[\s(])([+-]\d+)(?=[\s),]|$)/.exec(name);
    if (match?.[1]) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed)) return parsed;
    }
    return 0;
  }

  // A spell's caster level for @casterLevel
  get casterLevel(): number {
    return (this.actor as OwningActor | null)?.casterLevel?.(this) ?? 0;
  }

  // Narrowing these to Item.CreateData / CreateOperation breaks static-side
  // compatibility with Item.create's generic overloads (TS2417).
  // biome-ignore lint/suspicious/noExplicitAny: see above
  static async create(data: any, context: any = {}) {
    if (data.img === undefined) {
      data.img = OseItem.defaultIcons[data.type as OseItemType];
    }
    return Item.create(data, context);
  }

  static migrateData(source: {
    img?: string;
    type?: string;
    system?: { itemslots?: number; tags?: ItemTag[]; type?: string };
  }) {
    if (source?.img === "" && source.type) {
      source.img = OseItem.defaultIcons[source.type as OseItemType];
    }
    if (source?.system?.itemslots === undefined) {
      if ((source?.system?.tags ?? []).some((tag: ItemTag) => tag.value === "Two-handed") && source?.type === "weapon")
        (source.system as { itemslots?: number }).itemslots = 2;
      if (source?.system?.type === "heavy" && source.type === "armor") source.system.itemslots = 2;
    }

    return source;
  }

  // biome-ignore lint/suspicious/noExplicitAny: foundry Document lifecycle signatures
  async _preCreate(data: any, options: any, user: any) {
    const qtyValue = foundry.utils.getProperty(data, "system.quantity.value");
    if (typeof qtyValue === "number" && Number.isFinite(qtyValue)) {
      const name = data.name ?? this.name;
      if (name !== "GP (Bank)") {
        this.updateSource({ "system.quantity.value": Math.floor(qtyValue) } as never);
      } else {
        this.updateSource({ "system.quantity.value": Math.round(qtyValue * 100) / 100 } as never);
      }
    }
    return super._preCreate(data, options, user);
  }

  // biome-ignore lint/suspicious/noExplicitAny: foundry Document lifecycle signatures
  async _preUpdate(changed: any, options: any, user: any) {
    const qtyValue = foundry.utils.getProperty(changed, "system.quantity.value");
    if (typeof qtyValue === "number" && Number.isFinite(qtyValue)) {
      const name = changed.name ?? this.name;
      if (name !== "GP (Bank)") {
        foundry.utils.setProperty(changed, "system.quantity.value", Math.floor(qtyValue));
      } else {
        foundry.utils.setProperty(changed, "system.quantity.value", Math.round(qtyValue * 100) / 100);
      }
    }
    return super._preUpdate(changed, options, user);
  }

  get isIdentified(): boolean {
    return (this.system as AnyItemSystem)?.identified !== false;
  }

  get displayName(): string {
    if (game.user?.isGM || this.isIdentified) {
      return this.name ?? "";
    }
    const unidentified = (this.system as AnyItemSystem)?.unidentifiedName;
    if (unidentified && String(unidentified).trim()) {
      return String(unidentified).trim();
    }
    const localized = game.i18n?.localize?.("OSE.items.Unidentified");
    return localized && localized !== "OSE.items.Unidentified" ? localized : "Unidentified Item";
  }

  get displayDescription(): string {
    if (game.user?.isGM || this.isIdentified) {
      return (this.system as AnyItemSystem)?.description ?? "";
    }
    return (this.system as AnyItemSystem)?.unidentifiedDescription ?? "";
  }

  get isCounterVisible(): boolean {
    return Boolean(game.user?.isGM || !(this.system as AnyItemSystem)?.hideCounter);
  }

  #cloneDerivedSystem(): AnyItemSystem {
    const sys = this.system as AnyItemSystem;
    if (sys && typeof sys === "object") {
      return Object.assign(Object.create(Object.getPrototypeOf(sys)), sys);
    }
    return sys;
  }

  getVisibleAutoTags(): unknown[] {
    const allTags = (this.system as AnyItemSystem)?.autoTags ?? [];
    if (game.user?.isGM || this.isIdentified) return allTags;
    const manualValues = new Set(((this.system as AnyItemSystem)?.manualTags ?? []).map((t: ItemTag) => t.value));
    // biome-ignore lint/suspicious/noExplicitAny: DisplayTag filtering
    return allTags.filter((t: any) => !manualValues.has(t?.value) && !manualValues.has(t?.label));
  }

  prepareData() {
    super.prepareData();
  }

  async prepareDerivedData(): Promise<void> {
    const sys = this.system as AnyItemSystem | undefined;
    if (sys && Object.hasOwn(sys, "equipped") && this.effects) {
      const unequipped = !sys.equipped;
      for (const effect of this.effects as unknown as Iterable<object>) {
        Object.defineProperty(effect, "isSuppressed", {
          value: unequipped,
          configurable: true,
          writable: true,
        });
      }
    }
    // Rich text description (respects unidentified state for non-GM players)
    if (sys) {
      sys.enrichedDescription = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
        this.displayDescription,
        {
          secrets: game.user?.isGM,
        },
      );
    }
  }

  static chatListeners(html: HTMLElement) {
    // Use event delegation for buttons
    html.addEventListener("click", (event: MouseEvent) => {
      const button = (event.target as HTMLElement).closest(".card-buttons button");
      if (button) {
        OseItem._onChatCardAction(event);
      }

      const header = (event.target as HTMLElement).closest(
        ".ose.chat-card.collapsible :is(.chat-header, .card-header)",
      );
      if (header) {
        OseItem._onChatCardToggleContent(event);
      }
    });
  }

  async getChatData(_htmlOptions?: unknown) {
    const itemType = this.type;

    const itemData = this.#cloneDerivedSystem();

    // Item properties
    const props = [];

    if (itemType === "weapon" && (game.user?.isGM || this.isIdentified)) {
      for (const t of itemData.tags ?? []) {
        props.push(t.value);
      }
    }
    if (itemType === "spell") {
      props.push(`${itemData.class} ${itemData.lvl}`, itemData.range, itemData.duration);
    }
    if (Object.hasOwn(itemData, "equipped")) {
      props.push(itemData.equipped ? "Equipped" : "Not Equipped");
    }

    // Filter properties and return
    itemData.properties = props.filter((p) => !!p);
    return itemData;
  }

  async rollWeapon(options: Record<string, unknown> = {}) {
    const actor = this.actor as OwningActor;
    const isNPC = (actor.type as string) !== "character";
    const itemData = this.system;

    const buildRollData = (target: unknown = null) => ({
      item: {
        ...(this._source as Record<string, unknown>),
        _id: this.id ?? (this._source as { _id?: string })?._id,
        id: this.id,
        system: this.#cloneDerivedSystem(),
        name: this.displayName,
      },
      actor: this.actor as OwningActor,
      roll: {
        save: itemData.save,
        target,
      },
    });

    const dispatchAttack = async (attackType: string) => {
      const targets = game.user?.targets ? [...game.user.targets.values()] : [];
      const actorWithRollAttack = actor as unknown as {
        rollAttack?: (data: Record<string, unknown>, opts: Record<string, unknown>) => Promise<unknown> | unknown;
      };
      if (targets.length > 1 && typeof actorWithRollAttack.rollAttack === "function") {
        let dispatchedAny = false;
        for (const t of targets) {
          const targetOptions: Record<string, unknown> = { ...options };
          if (attackType === "missile" && !isNPC) {
            if (!(await this._handleAmmoConsumption(targetOptions))) {
              break;
            }
          }
          dispatchedAny = true;
          await actorWithRollAttack.rollAttack(buildRollData(t), {
            ...targetOptions,
            type: attackType,
          });
        }
        return dispatchedAny;
      }

      const callOptions: Record<string, unknown> = { ...options };
      if (attackType === "missile" && !isNPC) {
        if (!(await this._handleAmmoConsumption(callOptions))) {
          return false;
        }
      }
      // Copy callOptions keys back onto options so callers observing options in single-target calls still see them
      Object.assign(options, callOptions);
      actor.targetAttack(buildRollData(null), attackType, callOptions);
      return true;
    };

    const type = isNPC ? "attack" : itemData.missile && !itemData.melee ? "missile" : "melee";

    if (itemData.missile && itemData.melee && !isNPC) {
      // Dialog
      new foundry.applications.api.DialogV2({
        classes: ["ose", "dialog"],
        position: { width: 400, height: "auto" },
        window: { title: game.i18n?.localize?.("OSE.dialog.chooseAttackRange") || "Choose Attack Range" },
        content: "",
        buttons: [
          {
            action: "melee",
            icon: "fas fa-fist-raised",
            label: game.i18n.localize("OSE.Melee"),
            default: true,
            callback: () => {
              dispatchAttack("melee");
            },
          },
          {
            action: "missile",
            icon: "fas fa-bullseye",
            label: game.i18n.localize("OSE.Missile"),
            callback: async () => {
              await dispatchAttack("missile");
            },
          },
        ],
      }).render({ force: true });
      return true;
    }

    return dispatchAttack(type);
  }

  async _handleAmmoConsumption(options: Record<string, unknown>): Promise<boolean> {
    delete options.ammoOptions;
    delete options.selectedAmmo;
    delete options.selectedAmmoBonus;
    delete options.onConfirm;

    const mode = (game.settings.get(game.system.id, "automateAmmo") as string) || "warn";
    if (mode === "disabled") return true;

    const actor = this.actor as OwningActor;
    if (!actor) return true;

    const itemName = (this.name ?? "").toLowerCase();

    let requiredAmmo: string[] | null = null;
    let isThrown = false;

    if (itemName.includes("crossbow")) {
      requiredAmmo = ["bolt", "quarrel"];
    } else if (itemName.includes("bow")) {
      requiredAmmo = ["arrow"];
    } else if (itemName.includes("sling")) {
      requiredAmmo = ["stone", "bullet"];
    } else if (itemName.includes("blowpipe") || itemName.includes("blowgun")) {
      requiredAmmo = ["dart"];
    } else {
      isThrown = true;
    }

    if (isThrown) {
      const currentQty = (this.system as AnyItemSystem).quantity?.value ?? 0;
      if (currentQty <= 0 && mode === "enforce") {
        ui.notifications.error(game.i18n.format("OSE.error.outOfAmmo", { name: this.displayName }));
        return false;
      }
      options.onConfirm = async () => {
        const qty = (this.system as AnyItemSystem).quantity?.value ?? 0;
        if (qty > 0) {
          await this.update({ "system.quantity.value": Math.max(0, qty - 1) } as never);
          return null;
        }
        return game.i18n.format("OSE.error.outOfAmmo", { name: this.displayName });
      };
      return true;
    }

    // biome-ignore lint/suspicious/noExplicitAny: actor.items filter callback
    const validAmmo = actor.items.filter((i: any) => {
      if (i.type !== "item" && i.type !== "weapon") return false;
      const iName = (i.name ?? "").toLowerCase();
      return Boolean(requiredAmmo?.some((req) => iName.includes(req)));
    });

    // biome-ignore lint/suspicious/noExplicitAny: actor.items filter callback
    const availableAmmo = validAmmo.filter((i: any) => (i.system?.quantity?.value ?? 0) > 0);

    if (availableAmmo.length === 0) {
      if (mode === "enforce") {
        ui.notifications.error(game.i18n.format("OSE.error.noAmmoFound", { type: requiredAmmo?.[0] ?? "ammo" }));
        return false;
      }
      options.onConfirm = async (
        _form?: HTMLFormElement | null,
        rollData?: { data?: { roll?: Record<string, unknown> } },
      ) => {
        delete options.selectedAmmo;
        delete options.selectedAmmoBonus;
        if (rollData?.data?.roll) {
          delete rollData.data.roll.ammo;
        }
        return game.i18n.format("OSE.error.noAmmoFound", { type: requiredAmmo?.[0] ?? "ammo" });
      };
      return true;
    }

    // biome-ignore lint/suspicious/noExplicitAny: sort callback
    availableAmmo.sort((a: any, b: any) => {
      const aMagic = OseItem.extractAmmoBonus(a) !== 0 || a.name.includes("+");
      const bMagic = OseItem.extractAmmoBonus(b) !== 0 || b.name.includes("+");
      if (aMagic && !bMagic) return 1;
      if (!aMagic && bMagic) return -1;
      return a.name.localeCompare(b.name);
    });

    // biome-ignore lint/suspicious/noExplicitAny: map callback
    options.ammoOptions = availableAmmo.map((a: any) => {
      const ammoIdentified = a.isIdentified ?? a.system?.identified !== false;
      return {
        id: a.id,
        name: a.displayName ?? a.name,
        quantity: a.system.quantity.value,
        bonus: game.user?.isGM || ammoIdentified ? OseItem.extractAmmoBonus(a) : 0,
      };
    });

    // biome-ignore lint/suspicious/noExplicitAny: rollData passed from OseDice.Roll
    options.onConfirm = async (form: HTMLFormElement | null, rollData?: any) => {
      const ammoId =
        (form?.elements?.namedItem("ammoId") as HTMLSelectElement | HTMLInputElement)?.value ||
        // biome-ignore lint/suspicious/noExplicitAny: fallback form access
        (form as any)?.elements?.ammoId?.value ||
        // biome-ignore lint/suspicious/noExplicitAny: ammoOptions array
        (options.ammoOptions as any[])?.[0]?.id;
      const ammoItem = actor.items.get(ammoId) as (OseItem & { system?: AnyItemSystem }) | undefined;
      if (ammoItem) {
        const ammoDisplayName = ammoItem.displayName ?? ammoItem.name;
        const currentAmmoQty = ammoItem.system?.quantity?.value ?? 0;
        if (currentAmmoQty <= 0) {
          delete options.selectedAmmo;
          delete options.selectedAmmoBonus;
          if (rollData?.data?.roll) {
            delete rollData.data.roll.ammo;
          }
          if (mode === "enforce") {
            ui.notifications.error(game.i18n.format("OSE.error.outOfAmmo", { name: ammoDisplayName }));
          }
          return game.i18n.format("OSE.error.outOfAmmo", { name: ammoDisplayName });
        }

        const newQty = Math.max(0, currentAmmoQty - 1);
        await ammoItem.update({ "system.quantity.value": newQty } as never);

        const ammoBonus = OseItem.extractAmmoBonus(ammoItem);
        options.selectedAmmo = ammoItem;
        options.selectedAmmoBonus = ammoBonus;

        if (rollData) {
          if (rollData.data?.roll) {
            rollData.data.roll.ammo = ammoItem;
          }
          if (ammoBonus !== 0) {
            rollData.parts?.push(ammoBonus);
            const globalIgnore = game.settings?.get?.(game.system?.id ?? "ose", "ignoreAttackBonusOnDamageRoll");
            const actorIgnore = rollData.data?.actor?.system?.config?.ignoreBonusDamage;
            if (!globalIgnore && !actorIgnore && Array.isArray(rollData.data?.roll?.dmg)) {
              rollData.data.roll.dmg = [...rollData.data.roll.dmg, ammoBonus];
            }
          }
        }

        return `${ammoDisplayName} (${newQty} left)`;
      }
      return null;
    };

    return true;
  }

  async rollFormula(options: { event?: Event; skipDialog?: boolean } = {}) {
    const itemData = this.system as AnyItemSystem;

    if (!itemData.roll) {
      throw new Error("This Item does not have a formula to roll!");
    }
    if (this.type === "spell" && !this.actor && /@casterLevel\b/.test(itemData.roll)) {
      ui.notifications.warn(
        game.i18n.format("OSE.error.casterLevelNoActor", { name: this.name, formula: itemData.roll }),
      );
      return;
    }

    if (typeof Roll?.validate === "function" && !Roll.validate(itemData.roll)) {
      ui.notifications.warn(
        game.i18n.format("OSE.error.invalidRollFormula", { name: this.name, formula: itemData.roll }),
      );
      return;
    }

    const label = `${this.displayName}`;
    const rollParts = [itemData.roll];

    const type = itemData.rollType;

    const rollData: Record<string, unknown> = {
      actor: this.actor as OwningActor,
      item: {
        ...(this._source as Record<string, unknown>),
        _id: this.id ?? (this._source as { _id?: string })?._id,
        id: this.id,
        system: this.#cloneDerivedSystem(),
        name: this.displayName,
      },
      description: null,
      save: itemData.save,
      properties: this.getVisibleAutoTags(),
      roll: {
        type,
        target: itemData.effectiveTarget ?? itemData.rollTarget,
        blindroll: itemData.blindroll,
      },
    };

    if (this.type === "spell") {
      rollData.description = this.displayDescription;
      rollData.casterLevel = this.casterLevel;
    }

    const hasAbilityScore = Boolean(itemData.abilityScore);
    const skipDialog =
      options.skipDialog !== undefined
        ? options.skipDialog
        : hasAbilityScore
          ? skipRollDialogCheck(options.event as Event)
          : true;

    // Roll and return
    return OseDice.Roll({
      event: options.event,
      parts: rollParts,
      data: rollData,
      skipDialog,
      speaker: ChatMessage.getSpeaker({ actor: (this.actor as Actor | null) ?? undefined }),
      flavor: game.i18n.format("OSE.roll.formula", { label }),
      title: game.i18n.format("OSE.roll.formula", { label }),
    } as never);
  }

  async spendSpell(options: Record<string, unknown> = {}) {
    if (this.type !== "spell") throw new Error("Trying to spend a spell on an item that is not a spell.");

    const itemData = this.system;
    // Modules can cancel the cast, or keep the spell memorised with consume: false.
    const config = { consume: true };
    if (Hooks.call("ose.preSpendSpell", this, config) === false) return;
    if (config.consume) await this.update({ system: { cast: (itemData.cast ?? 0) - 1 } });

    if (itemData.roll) {
      await this.rollFormula(options);
    } else {
      await this.show({ skipDialog: true });
    }
  }

  _getRollTag(data: AnyItemSystem): DisplayTag | undefined {
    if (data.roll) {
      const target = data.effectiveTarget ?? data.rollTarget;
      const roll = `${data.roll}${
        target ? CONFIG.OSE.roll_type[data.rollType as keyof typeof CONFIG.OSE.roll_type] : ""
      }${target || ""}`;
      return {
        label: `${game.i18n.localize("OSE.items.Roll")} ${roll}`,
      };
    }
    return undefined;
  }

  _getSaveTag(data: AnyItemSystem): DisplayTag | undefined {
    if (data.save) {
      return {
        label: CONFIG.OSE.saves_long[data.save],
        icon: "fa-skull",
      };
    }
    return undefined;
  }

  getAutoTagList(): DisplayTag[] {
    const tagList: DisplayTag[] = [];
    const data = this.system as AnyItemSystem;
    const itemType = this.type;

    switch (itemType) {
      case "container":
      case "item": {
        break;
      }

      case "weapon": {
        tagList.push({ label: data.damage as string, icon: "fa-tint" });
        if (data.missile) {
          tagList.push({
            label: `${data.range.short}/${data.range.medium}/${data.range.long}`,
            icon: "fa-bullseye",
          });
        }

        // Push manual tags
        data.tags.forEach((t) => {
          tagList.push({ label: t.value });
        });
        break;
      }

      case "armor": {
        tagList.push({ label: CONFIG.OSE.armor[data.type as keyof typeof CONFIG.OSE.armor], icon: "fa-tshirt" });
        break;
      }

      case "spell": {
        tagList.push({ label: data.class }, { label: data.range as string }, { label: data.duration });
        break;
      }

      case "ability": {
        const reqs = (data.requirements ?? "").split(",");
        for (const req of reqs) {
          tagList.push({ label: req });
        }
        break;
      }
    }

    const rollTag = this._getRollTag(data);
    if (rollTag) {
      tagList.push(rollTag);
    }

    const saveTag = this._getSaveTag(data);
    if (saveTag) {
      tagList.push(saveTag);
    }

    return tagList;
  }

  /**
   * Push a manual tag to the item.
   * This will automatically fill in the checkboxes for melee, slow, and missile tags, skipping the tag list.
   * If the tag has one of these special tags in parentheses (e.g. "Bulky (Slow)"), the Slow checkbox
   * will be checked, and the tag will be added to the list with the title "Bulky".
   *
   * @param {string[]} values - The values of the tags to add.
   * @returns {Promise<OseItem|undefined>>} - The updated Document instance, or undefined if not updated
   */
  async pushManualTag(values: string[]) {
    const data = this?.system as AnyItemSystem;
    let update: ItemTag[] = [];
    if (data.tags) {
      update = data.tags;
    }
    const newData: Record<string, unknown> = {};
    const regExp = /\(([^)]+)\)/;
    values.forEach((val) => {
      // Catch infos in brackets
      const matches = regExp.exec(val);
      let title = "";
      let trimmedVal = "";
      if (matches) {
        title = matches[1] ?? "";
        trimmedVal = val.slice(0, Math.max(0, matches.index)).trim();
      } else {
        trimmedVal = val.trim();
        title = trimmedVal;
      }
      // Auto fill checkboxes
      switch (title.toLowerCase()) {
        case CONFIG.OSE.tags.melee.toLowerCase(): {
          newData.melee = true;
          break;
        }

        case CONFIG.OSE.tags.slow.toLowerCase(): {
          newData.slow = true;
          break;
        }

        case CONFIG.OSE.tags.missile.toLowerCase(): {
          newData.missile = true;
          break;
        }
      }

      // Add the tag if it has a specific title or if it is not a checkbox
      if (title !== trimmedVal || (!newData.melee && !newData.slow && !newData.missile)) {
        update.push({
          title,
          value: trimmedVal,
          label: trimmedVal,
        });
      }

      if (trimmedVal === "Two-handed" && (this.type as string) === "weapon") {
        newData.itemslots = 2;
      }
    });
    newData.tags = update;
    return this.update({ system: newData });
  }

  /** Hide a rule warning for this item until the character's classes or race change. */
  dismissWarning(key: string, context: string) {
    const current = (this.getFlag(game.system.id as never, "dismissedWarnings" as never) ?? {}) as Record<
      string,
      string
    >;
    return this.setFlag(game.system.id as never, "dismissedWarnings" as never, { ...current, [key]: context } as never);
  }

  /**
   * Remove a manual tag from the item.
   *
   * @param {string} value - The value of the tag to remove.
   * @returns {Promise<OseItem|undefined>} - The updated Document instance, or undefined if not updated
   */
  popManualTag(value: string) {
    const itemData = this.system as AnyItemSystem;

    const { tags } = itemData;
    if (!tags) return;

    const update = tags.filter((el: ItemTag) => el.value.toLowerCase() !== value.toLowerCase());
    const newData = {
      tags: update,
    };
    return this.update({ system: newData });
  }

  roll(options: Record<string, unknown> = {}) {
    const itemData = this.system as AnyItemSystem;
    switch (this.type) {
      case "weapon": {
        this.rollWeapon(options);
        break;
      }

      case "spell": {
        this.spendSpell(options);
        break;
      }

      case "ability": {
        if (itemData.roll) {
          this.rollFormula(options);
        } else {
          this.show();
        }
        break;
      }

      case "item":
      case "armor": {
        this.show();
        break;
      }
      // No default
    }
  }

  /**
   * Show the item to Chat, creating a chat card which contains follow up attack or damage roll options
   *
   * @returns {Promise}
   */
  async show(_options: Record<string, unknown> = {}) {
    const itemType = this.type;
    // Basic template rendering data
    const token = (this.actor as OwningActor | null)?.token;
    const templateData: Record<string, unknown> = {
      actor: this.actor as OwningActor,
      tokenId: token ? `${token.parent?.id}.${token.id}` : null,
      item: {
        ...(this._source as Record<string, unknown>),
        _id: this.id ?? (this._source as { _id?: string })?._id,
        id: this.id,
        system: this.#cloneDerivedSystem(),
        name: this.displayName,
      },
      itemId: this.id ?? (this._source as { _id?: string })._id,
      data: { ...(await this.getChatData()), description: this.displayDescription },
      labels: (this as unknown as Record<string, unknown>).labels,
      isHealing: (this as unknown as Record<string, unknown>).isHealing,
      hasDamage: (this as unknown as Record<string, unknown>).hasDamage,
      isSpell: itemType === "spell",
      hasSave: (this as unknown as Record<string, unknown>).hasSave,
      config: CONFIG.OSE,
    };
    const chatItemData = templateData.data as AnyItemSystem;
    if (itemType === "spell") templateData.casterLevel = this.casterLevel;
    templateData.rollFormula = OseTags.displayFormula(chatItemData.roll ?? "", templateData);
    chatItemData.properties = this.getVisibleAutoTags();

    // Render the chat card template
    const template = `${OSE.systemPath()}/templates/chat/item-card.html`;
    const html = await foundry.applications.handlebars.renderTemplate(template, templateData);

    // Basic chat message data
    const chatData: Record<string, unknown> = {
      user: game.user.id,
      style: CONST.CHAT_MESSAGE_STYLES.OTHER,
      content: html,
      speaker: ChatMessage.getSpeaker({ actor: (this.actor as Actor | null) ?? undefined }),
    };

    // Toggle default roll mode
    const rollMode = getRollMode();
    if (["gmroll", "blindroll"].includes(rollMode)) chatData.whisper = ChatMessage.getWhisperRecipients("GM");
    if (rollMode === "selfroll") chatData.whisper = [game.user.id];
    if (rollMode === "blindroll") chatData.blind = true;

    // Create the chat message
    return ChatMessage.create(chatData as never);
  }

  /**
   * Handle toggling the visibility of chat card content when the header is clicked
   *
   * @param {Event} event - The originating click event
   * @private
   */
  static _onChatCardToggleContent(event: Event) {
    event.preventDefault();
    (event.target as HTMLElement).closest(".chat-card")?.classList.toggle("collapsed");
  }

  static async _onChatCardAction(event: Event): Promise<unknown> {
    event.preventDefault();

    // Extract card data
    const button = (event.target as HTMLElement | null)?.closest(".card-buttons button") as HTMLButtonElement | null;
    if (!button) return undefined;
    button.disabled = true;

    try {
      const card = button.closest(".chat-card") as HTMLElement | null;
      if (!card) return undefined;
      const messageEl = card.closest(".message") as HTMLElement | null;
      const messageId = messageEl?.dataset?.messageId;
      const message = messageId ? game.messages.get(messageId) : undefined;
      const { action } = button.dataset;

      // Validate permission to proceed with the roll
      const isTargetted = action === "save";
      if (!(isTargetted || game.user.isGM || message?.isAuthor)) return undefined;

      // Get the Actor from a synthetic Token or world Actor
      const actor = OseItem._getChatCardActor(card);
      if (!actor) return undefined;

      // Get the Item
      const item = actor.items.get(card.dataset.itemId as string) as OseItem | undefined;
      if (!item) {
        return ui.notifications.error(
          game.i18n.format("OSE.error.itemNoLongerExistsOnActor", {
            actorName: actor.name,
            itemId: card.dataset.itemId ?? "",
          }),
        );
      }

      // Get card targets
      let targets: OwningActor[] = [];
      if (isTargetted) {
        targets = OseItem._getChatCardTargets(card);
      }

      // Attack and Damage Rolls
      switch (action) {
        case "damage": {
          const sys = item.system as AnyItemSystem;
          const rollType = sys?.melee ? "melee" : sys?.missile ? "missile" : undefined;
          await (actor as unknown as { rollDamage: (attData: unknown, opts: unknown) => Promise<unknown> }).rollDamage(
            {
              item,
              actor,
              label: item.displayName || item.name,
              roll: {
                dmg: sys?.damage,
                type: rollType,
              },
            },
            { event },
          );
          break;
        }

        case "formula": {
          await item.rollFormula({ event });
          break;
        }

        case "save": {
          if (targets.length === 0) {
            ui.notifications.error(game.i18n.localize("OSE.error.noTokenControlled"));
            return false;
          }
          for (const t of targets) {
            await t.rollSave(button.dataset.save, { event });
          }

          break;
        }
        // No default
      }

      return undefined;
    } finally {
      button.disabled = false;
    }
  }

  static _getChatCardActor(card: HTMLElement): OwningActor | null {
    // Case 1 - a synthetic actor from a Token
    const tokenKey = card.dataset.tokenId;
    if (tokenKey) {
      const [sceneId, tokenId] = tokenKey.split(".");
      const scene = game.scenes.get(sceneId as string);
      if (!scene) return null;
      const tokenData = scene.getEmbeddedDocument("Token", tokenId as string, {});
      if (!tokenData) return null;
      const token = new (Token as unknown as new (data: unknown) => { actor: OwningActor })(tokenData);
      return token.actor;
    }

    // Case 2 - use Actor ID directory
    const { actorId } = card.dataset;
    return game.actors.get(actorId as string) || null;
  }

  static _getChatCardTargets(_card: HTMLElement) {
    const { character } = game.user;
    const { controlled } = canvas.tokens as unknown as { controlled: { actor?: OwningActor }[] };
    const targets = controlled.flatMap((t) => (t.actor ? [t.actor] : []));
    if (character && controlled.length === 0) targets.push(character);
    return targets;
  }
}
