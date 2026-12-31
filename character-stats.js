"use strict";

// The catalogue is exported from PlayerStatRules, PlayerCombat and item assets.
// The planner models equipped items only, with an empty pack and no temporary effects.
const buildAttributes = ["agility","strength","fortitude","magic"];
const { rules: buildRules, armour: suits, weapons, shields } = window.CharacterGear;

function pointBudget(level) {
  return buildRules.startingPoints + level - 1;
}

function buildStats(build) {
  const rules = buildRules;
  const suit = suits[build.armour], weapon = weapons[build.weapon];
  const shield = !weapon.twoHanded && shields[build.shield];
  const worn = key => (suit[key] || 0) + (weapon[key] || 0) + (shield?.[key] || 0);
  const bonus = buildAttributes.map(worn);
  const totals = bonus.map((value, i) => value + build.assigned[i]);
  const [agility, strength, fortitude, magic] = totals;
  const remaining = pointBudget(build.level) - build.assigned.reduce((a,b) => a+b, 0);
  const armour = worn("armour");
  const weight = Math.max(0, worn("weightGrams") / 1000);
  const capacity = rules.baseCarryKg + strength * rules.carryKgPerStrength;
  const load = Math.min(1, Math.max(0, 2 - weight / capacity));
  const speed = Math.min(rules.maximumAttackSpeed, 1 + agility * rules.attackSpeedPercent / 100);
  const move = Math.min(rules.maximumMovement, 1 + agility * rules.movementPercent / 100);
  const movement = (load * move - 1) * 100;
  return {
    bonus, totals, remaining,
    damage: weapon.damage * Math.min(100, 1 + strength * rules.damagePercent / 100),
    interval: weapon.seconds / Math.max(.1, Math.min(5, weapon.speed * speed)),
    crit: Math.min(rules.maximumCritPercent, rules.baseCritPercent + agility * rules.criticalChancePercent),
    criticalDamage: rules.criticalMultiplier * 100 + weapon.crit,
    armour,
    reduction: 100 * armour / (armour + rules.armourK),
    block: worn("blockValue"),
    posture: rules.basePosturePercent + fortitude * rules.posturePercentPerPoint + worn("posturePercent"),
    health: rules.maximumHealth + fortitude * rules.healthPerPoint,
    regeneration: rules.baseRegeneration + fortitude * rules.regenerationPerPoint,
    mana: rules.baseMana + magic * rules.manaPerPoint,
    manaRegen: rules.baseManaRegeneration + magic * rules.manaRegenerationPerPoint,
    sprint: movement, swim: movement, taken: 1,
    jump: Math.min((rules.maximumJumpHeight - 1) * 100, strength * rules.jumpHeightPercent),
    weight, capacity, mass: rules.massKg + weight
  };
}

function newBuild(profile) {
  return {level:1, assigned:[0,0,0,0], armour:profile.suit, weapon:profile.weapon, shield:profile.shield || ""};
}

// Allocate the entire budget proportionally, including leftover points.
function distributePoints(weights, budget) {
  const sum = weights.reduce((a,b) => a+b, 0);
  const exact = weights.map(value => value*budget / sum);
  const result = exact.map(Math.floor);
  const order = exact.map((x,i) => i).sort((a,b) => (exact[b]-result[b]) - (exact[a]-result[a]));
  const rest = budget - result.reduce((a,b) => a+b, 0);
  for (let i = 0; i < rest; i++) result[order[i]]++;
  return result;
}

const statGroups = [
  ["Offence","Strength",[
    ["damage","Weapon damage"," / hit"],["interval","Attack speed","s"],
    ["crit","Critical chance","%"],["criticalDamage","Critical damage","%"]
  ]],
  ["Vitals","Magic",[
    ["health","Maximum health"],["regeneration","Health regen"," / sec"],
    ["mana","Maximum mana"],["manaRegen","Mana regen"," / sec"]
  ]],
  ["Defence","Fortitude",[
    ["armour","Armour"],["reduction","Physical reduction","%"],["taken","Damage taken","×"],
    ["block","Block value"],["posture","Posture","%"]
  ]],
  ["Movement","Agility",[
    ["sprint","Sprinting speed","%"],["swim","Swimming speed","%"],["jump","Jump height","%"]
  ]],
  ["Carry weight","CarryWeight",[
    ["weight","Carried weight"," kg"],["capacity","Carry capacity"," kg"],["mass","Total mass"," kg"]
  ]]
];

function statNumber(n, digits = 2) {
  return Number(n.toFixed(digits)).toString();
}

function statText(key, value, unit = "") {
  const signed = ["sprint","swim","jump"].includes(key);
  const digits = key === "reduction" ? 1 : unit === " kg" ? 3 : 2;
  const n = key === "interval" ? value.toFixed(2) : statNumber(value, digits);
  return (signed && value > 0 ? "+" : "") + n + unit;
}
