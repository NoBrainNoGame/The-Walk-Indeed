const { chromium } = require("playwright")
const results = []
const check = (name, ok, info = "") => { results.push([ok ? "PASS" : "FAIL", name, info]) }
;(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on("pageerror", (e) => errors.push(e.stack.slice(0, 300)))
  await page.goto("http://localhost:4173/?seed=7"); await page.waitForTimeout(800)
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("settings", JSON.stringify({ aiTalk: false })) })
  await page.goto("http://localhost:4173/?seed=7"); await page.waitForTimeout(1500)
  await page.keyboard.press("Enter"); await page.waitForTimeout(3000)
  const ev = (fn, arg) => page.evaluate(fn, arg)
  const wait = (ms) => page.waitForTimeout(ms)

  // 1. Solo start
  const solo = await ev(() => __SURVIVAL__.survivors.length)
  check("solo start", solo === 1, `troop ${solo}`)

  // 2. Weapons
  for (const [weapon, ammo] of [["shotgun", "shells"], ["rifle", "rifleAmmo"], ["crossbow", "bolts"], ["spear", null]]) {
    const r = await ev(async ([weapon, ammo]) => {
      const s = __SURVIVAL__, n = s.leader
      for (const z of [...s.zombies]) s.killZombie(z)
      n.inventory.add(weapon, 1); if (ammo) n.inventory.add(ammo, 20)
      n.health = n.maxHealth
      n.equip(weapon)
      const z = s.addZombie({ x: n.position.x + (ammo ? 160 : 60), y: n.position.y })
      let noise = 0
      const orig = s.makeNoise.bind(s)
      s.makeNoise = (p, v) => { noise = Math.max(noise, v); return orig(p, v) }
      for (let i = 0; i < 12 && !z.isDestroyed && z.isStanding; i++) {
        n.lookAt(z.position); n.attack(z)
        await new Promise((r) => setTimeout(r, weapon === "spear" ? 750 : 1500))
      }
      s.makeNoise = orig
      return { down: z.isDestroyed || !z.isStanding, ammoLeft: ammo ? n.inventory.count(ammo) : null, noise, weapon: n.weapon }
    }, [weapon, ammo])
    check(`weapon ${weapon}`, r.down && r.weapon === weapon, JSON.stringify(r))
  }

  // 3. Camp blueprint + build order + stash + gate
  const camp = await ev(() => {
    const s = __SURVIVAL__, n = s.leader, T = 48
    for (const z of [...s.zombies]) s.killZombie(z)
    const tx = Math.floor(n.position.x / T) - 3, ty = Math.floor(n.position.y / T) - 3
    const fire = s.camp.place("campfire", tx + 3, ty + 3); s.camp.work(fire, 1e9)
    const stash = s.camp.place("stash", tx + 2, ty + 2); s.camp.work(stash, 1e9)
    stash.stock.add("planks", 40); stash.stock.add("nails", 60); stash.stock.add("scrap", 10)
    const placed = s.planStructures("barricade", [
      ...Array.from({ length: 7 }, (_, i) => ({ tx: tx + i, ty })),
      ...Array.from({ length: 7 }, (_, i) => ({ tx: tx + i, ty: ty + 6 })),
    ])
    s.planStructures("gate", [{ tx: tx + 3, ty }])
    const helper = s.addSurvivor("daryl", { position: { x: (tx + 3) * T, y: (ty + 3) * T } })
    helper.setOrder("build")
    window.__camp = { tx, ty }
    return { placed, gate: s.camp.siteAt(tx + 3, ty)?.kind, sites: [...s.camp.sites].length }
  })
  check("blueprint placed + gate replaces plan", camp.placed === 14 && camp.gate === "gate", JSON.stringify(camp))
  await wait(40000)
  const progress = await ev(() => { const s = __SURVIVAL__; const all = [...s.camp.sites]; return { built: all.filter((x) => x.built).length, total: all.length, stashPlanks: [...s.camp.sites].find((x) => x.kind === "stash").stock.count("planks") } })
  check("build order works on plan using stash", progress.built > 3 && progress.stashPlanks < 40, JSON.stringify(progress))
  const gate = await ev(() => {
    const s = __SURVIVAL__, { tx, ty } = window.__camp
    const site = [...s.camp.sites].find((x) => x.kind === "gate"); if (!site) return { missing: true, kinds: [...s.camp.sites].map((x) => x.kind + '@' + (x.tx - tx) + ',' + (x.ty - ty)) }; s.camp.work(site, 1e9); const gx = site.tx, gy = site.ty
    s.terrain.troopPass = true; const troop = s.terrain.isSolidTile(gx, gy)
    s.terrain.troopPass = false; const others = s.terrain.isSolidTile(gx, gy)
    return { troop, others }
  })
  check("gate opens for the troop only", gate.troop === false && gate.others === true, JSON.stringify(gate))

  // 4. Garden
  const garden = await ev(async () => {
    const s = __SURVIVAL__, n = s.leader, T = 48
    const tx = Math.floor(n.position.x / T) - 2, ty = Math.floor(n.position.y / T) + 2
    const g = s.camp.place("garden", tx, ty); s.camp.work(g, 1e9)
    g.growMs = 149000
    await new Promise((r) => setTimeout(r, 1500))
    const crops = g.crops
    n.position.set(g.position.x, g.position.y + 40)
    const got = s.camp.harvest(g, n)
    return { crops, got, veg: n.inventory.count("vegetables") }
  })
  check("garden grows and harvests", garden.crops >= 2 && garden.got >= 2, JSON.stringify(garden))

  // 5. Workbench recipes
  const craft = await ev(async () => {
    const s = __SURVIVAL__, n = s.leader, T = 48
    const tx = Math.floor(n.position.x / T) + 1, ty = Math.floor(n.position.y / T)
    const w = s.camp.place("workbench", tx, ty); s.camp.work(w, 1e9)
    n.inventory.add("planks", 2); n.inventory.add("nails", 4)
    const before = n.bag.count("bolts")
    const ok = n.craft(w, "bolts")
    await new Promise((r) => setTimeout(r, 4600))
    return { ok, gained: n.bag.count("bolts") - before }
  })
  check("workbench crafts bolts", craft.ok && craft.gained === 5, JSON.stringify(craft))

  // 6. Vehicle fuel range
  const fuel = await ev(() => {
    const s = __SURVIVAL__
    const car = s.vehicles.find((v) => v.kind === "car")
    return car ? { tank: car.definition.tank, perTile: car.definition.consumption, range: car.definition.tank / car.definition.consumption } : null
  })
  check("car range covers km", fuel && fuel.range >= 6000, JSON.stringify(fuel))

  // 7. Loot by place
  const loot = await ev(() => {
    const s = __SURVIVAL__, g = s.terrain.generator
    let gas = null
    for (let cy = -8; cy <= 8 && !gas; cy++) for (let cx = -8; cx <= 8 && !gas; cx++) { const p = g.roads.minorInCell(cx, cy); if (p && p.kind === "gasStation") gas = p }
    if (!gas) return null
    const b = g.buildingsOf(gas)
    return { buildings: b.length, place: b[0]?.place, containers: b.reduce((n, x) => n + x.containers.length, 0) }
  })
  check("roadside place has a building with its loot place", loot && loot.buildings >= 1 && loot.place === "gasStation", JSON.stringify(loot))

  // 8. Save / reload keeps plan, stash and garden
  const before = await ev(() => { const s = __SURVIVAL__; s.save(); return { sites: [...s.camp.sites].length, troop: s.survivors.length } })
  await page.goto("http://localhost:4173/?seed=7"); await wait(1500)
  await page.keyboard.press("Enter"); await wait(3000)
  const after = await ev(() => { const s = __SURVIVAL__; const all = [...s.camp.sites]; const stash = all.find((x) => x.kind === "stash"); return { sites: all.length, troop: s.survivors.length, stash: stash?.stock?.count("nails") ?? -1, unbuilt: all.filter((x) => !x.built).length } })
  check("save keeps the plan, stash and troop", after.sites === before.sites && after.troop === before.troop && after.stash >= 0, JSON.stringify({ before, after }))

  // 9. Core GDD systems quick checks
  const core = await ev(async () => {
    const s = __SURVIVAL__, n = s.leader, out = {}
    for (const z of [...s.zombies]) s.killZombie(z)
    n.satiety = 20; n.inventory.add("cannedFood", 1); n.eat(); out.eat = n.satiety > 20
    n.health = 50; n.inventory.add("bandage", 1); n.care(n); out.heal = n.health > 50
    const spot = s.terrain.findContainer ? null : null
    out.quests = typeof s.requestHelp === "function"
    out.vehicles = s.vehicles.length
    out.strangers = typeof s.addStranger === "function"
    return out
  })
  check("eat and heal", core.eat && core.heal, JSON.stringify(core))

  console.log(results.map((r) => r.join(" | ")).join("\n"))
  console.log("page errors", errors.length, errors.slice(0, 3))
  await browser.close()
})()
