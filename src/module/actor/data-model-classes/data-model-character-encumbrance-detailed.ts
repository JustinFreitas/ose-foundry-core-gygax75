/**
 * @file A class representing the "Detailed" encumbrance scheme from Old School Essentials: Classic Fantasy
 */
import OseDataModelCharacterEncumbrance, { type CharacterEncumbrance } from "./data-model-character-encumbrance";

/**
 * @todo Add template path for encumbrance bar
 * @todo Add template path for inventory item row
 */
export default class OseDataModelCharacterEncumbranceDetailed
  extends OseDataModelCharacterEncumbrance
  implements CharacterEncumbrance
{
  static templateEncumbranceBar = "";

  static templateInventoryRow = "";

  /**
   * The machine-readable label for this encumbrance scheme
   */
  static type = "detailed";

  /**
   * The human-readable label for this encumbrance scheme
   */
  static localizedLabel = "OSE.Setting.EncumbranceDetailed";

  /**
   * The weight (in coins) to add to the total weight value if the character has adventuring gear
   */
  static gearWeight = 80;

  #weight = 0;

  #hasAdventuringGear;

  constructor(max: number | null = null, items: Item[] = []) {
    super(OseDataModelCharacterEncumbranceDetailed.type, max);
    this.#hasAdventuringGear = items.some((i: Item) => i.type === "item" && !i.system.treasure);
    this.#weight =
      items.reduce((acc, item: Item) => {
        const {
          type,
          system: { treasure, quantity, weight },
        } = item;
        if (type === "spell" || type === "ability") return acc;

        let value = acc;

        if (type === "item" && treasure) {
          value +=
            (item.system as { cumulativeWeight?: number }).cumulativeWeight ??
            (quantity?.max && quantity.max > 0
              ? ((weight ?? 0) / quantity.max) * (quantity?.value ?? 0)
              : (quantity?.value ?? 0) * (weight ?? 0));
        }
        if (["weapon", "armor", "container"].includes(type)) {
          const cumWeight = (item.system as { cumulativeWeight?: number }).cumulativeWeight;
          if (typeof cumWeight === "number") {
            value += cumWeight;
          } else {
            const qty = type === "weapon" ? (quantity?.value ?? 1) : quantity?.value || 1;
            value += quantity?.max && quantity.max > 0 ? ((weight ?? 0) / quantity.max) * qty : (weight ?? 0) * qty;
          }
        }

        return value;
      }, 0) + (this.#hasAdventuringGear ? OseDataModelCharacterEncumbranceDetailed.gearWeight : 0);
  }

  static defineSchema() {
    const { ArrayField, BooleanField, NumberField, SchemaField, StringField } = foundry.data.fields;

    return new SchemaField({
      variant: new StringField({
        initial: OseDataModelCharacterEncumbranceDetailed.type,
      }),
      enabled: new BooleanField({ initial: true }),
      encumbered: new BooleanField({ initial: false }),
      pct: new NumberField({ integer: false, initial: 0, min: 0, max: 100 }),
      steps: new ArrayField(new NumberField()),
      value: new NumberField({ integer: false }),
      max: new NumberField({
        integer: false,
        nullable: true,
        initial: null,
      }),
      atFirstBreakpoint: new BooleanField({ initial: false }),
      atSecondBreakpoint: new BooleanField({ initial: false }),
      atThirdBreakpoint: new BooleanField({ initial: false }),
      nextBreakpointValue: new NumberField({ nullable: true, required: false, initial: null }),
      untilNextBreakpoint: new NumberField({ nullable: true, required: false, initial: null }),
    });
  }

  get steps() {
    return Object.values(OseDataModelCharacterEncumbrance.encumbranceSteps);
  }

  get value(): number {
    return this.#weight;
  }
}
