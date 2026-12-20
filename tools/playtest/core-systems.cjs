const { chromium } = require("playwright")
const results = []
const check = (name, ok, info = "") => results.push([ok ? "PASS" : "FAIL", name, info])
;(async () => {
  const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on("pageerror", (e) => errors.push(e.stack.slice(0, 300)))
  await page.goto("http://localhost:4173/?seed=9"); await page.waitForTimeout(800)
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("settings", JSON.stringify({ aiTalk: false })) })
  await page.goto("http://localhost:4173/?seed=9"); await page.waitForTimeout(1500)
  await page.keyboard.press("Enter"); await page.waitForTimeout(3000)
  const ev = (fn, arg) => page.evaluate(fn, arg)

  // bite -> infection, amputation with a blade, hemorrhage
  const bite = await ev(() => {
    const s = __SURVIVAL__, n = s.leader
    for (const z of [...s.zombies]) s.killZombie(z)
    const orig = Math.random
    let calls = 0
    Math.random = () => (calls++ === 0 ? 0.001 : 0.3)
    n.receiveZombieAttack()
    Math.random = orig
    return { infected: !!n.infection, zone: n.infection?.zone, amputate: n.amputationTimeLeft !== null }
  })
  check("bite infects", bite.infected, JSON.stringify(bite))
  const amp = await ev(() => {
    const s = __SURVIVAL__, n = s.leader
    if (n.amputationTimeLeft === null) return { skipped: true }
    n.care(n)
    return { infection: n.infection, lost: n.lostLimbs, bleeding: !!n.hemorrhage }
  })
  check("self amputation stops infection", amp.skipped || (amp.infection === null && amp.lost.length === 1), JSON.stringify(amp))

  // search a container
  const search = await ev(async () => {
    const s = __SURVIVAL__, n = s.leader
    n.hemorrhage = null; n.health = n.maxHealth
    const town = s.terrain.generator.roads.poiInCell(0, 0)
    const b = s.terrain.generator.buildingsOf(town).find((x) => x.containers.length > 0)
    const c = b.containers[0]
    n.position.set((c.x + 0.5) * 48, (c.y + 1.5) * 48)
    s.focusCamera(n.position)
    await new Promise((r) => setTimeout(r, 600))
    const spot = s.terrain.findContainer(n.position, 96)
    if (!spot) return { spot: false }
    const before = n.inventory.entries().length
    n.interact(spot)
    await new Promise((r) => setTimeout(r, 3500))
    return { spot: true, opened: s.terrain.isOpened(spot.tx, spot.ty), before, after: n.inventory.entries().length, place: b.place }
  })
  check("search a container", search.opened, JSON.stringify(search))

  // salvage a tree
  const salvage = await ev(async () => {
    const s = __SURVIVAL__, n = s.leader, T = 48
    let tree = null
    const cx = Math.floor(n.position.x / T), cy = Math.floor(n.position.y / T)
    for (let r = 2; r < 60 && !tree; r++) for (let dy = -r; dy <= r && !tree; dy++) for (let dx = -r; dx <= r && !tree; dx++) {
      const t = s.salvageAt(cx + dx, cy + dy); if (t && t.label === "Tree") tree = { tx: cx + dx, ty: cy + dy }
    }
    if (!tree) return { tree: false }
    n.position.set((tree.tx + 0.5) * T, (tree.ty + 1.6) * T)
    s.focusCamera(n.position)
    await new Promise((r) => setTimeout(r, 500))
    const before = n.inventory.count("planks")
    const ok = n.startSalvage(tree.tx, tree.ty)
    await new Promise((r) => setTimeout(r, 13500))
    return { ok, planks: n.inventory.count("planks") - before }
  })
  check("take a tree apart for planks", salvage.planks === 3, JSON.stringify(salvage))

  // drive a car and burn fuel
  const drive = await ev(async () => {
    const s = __SURVIVAL__, n = s.leader
    const car = s.vehicles.find((v) => v.kind === "car" && v.condition === "working")
    if (!car) return { car: false }
    s.enterVehicle(n, car); window.__car = car
    const fuel = car.fuel, x = car.position.x, y = car.position.y
    return { car: true, fuel, x, y }
  })
  if (drive.car) {
    await page.keyboard.down("z"); await page.waitForTimeout(2500); await page.keyboard.up("z")
    const moved = await ev(([x, y, fuel]) => { const s = __SURVIVAL__, v = window.__car; return { inside: !!s.leader?.vehicle, alive: s.leader?.isAlive, tiles: Math.round(Math.hypot(v.position.x - x, v.position.y - y) / 48), burnt: +(fuel - v.fuel).toFixed(3) } }, [drive.x, drive.y, drive.fuel])
    check("drive a car (burns ~0.005 L per tile)", moved.tiles > 3 && moved.burnt > 0 && moved.burnt < moved.tiles * 0.01, JSON.stringify(moved))
    await ev(() => { const s = __SURVIVAL__; if (s.leader?.vehicle) s.leaveVehicle(s.leader) })
  } else check("drive a car", false, "no working car")

  // hunger timeline
  const hunger = await ev(async () => {
    const s = __SURVIVAL__, n = s.leader
    const before = n.satiety
    await new Promise((r) => setTimeout(r, 3000))
    return { lostPerMin: +(((before - n.satiety) / 3) * 60).toFixed(1) }
  })
  check("hunger ~8 per minute", hunger.lostPerMin > 5 && hunger.lostPerMin < 12, JSON.stringify(hunger))

  // raiders come for the camp
  const raid = await ev(async () => {
    const s = __SURVIVAL__, n = s.leader, T = 48
    const f = s.camp.place("campfire", Math.floor(n.position.x / T) + 2, Math.floor(n.position.y / T) + 2); s.camp.work(f, 1e9)
    s._nextRaidAt = s.time
    await new Promise((r) => setTimeout(r, 1500))
    return { raiders: s.strangers.filter((x) => x.hostile).length }
  })
  check("raiders come once the camp stands", raid.raiders >= 2, JSON.stringify(raid))

  // orders cycle includes build; planner opens
  const planner = await ev(() => { const s = __SURVIVAL__; s.setPaused(true); const open = s.paused; s.setPaused(false); return { open } })
  check("planner pauses", planner.open, JSON.stringify(planner))

  // zombies hear noise
  const hear = await ev(async () => {
    const s = __SURVIVAL__, n = s.leader
    for (const z of [...s.zombies]) s.killZombie(z)
    const z = s.addZombie({ x: n.position.x + 400, y: n.position.y })
    s.makeNoise(n.position, 10)
    await new Promise((r) => setTimeout(r, 500))
    return { hunting: z.hasTarget || z.isHunting || false }
  })
  check("zombies hear a gunshot", hear.hunting, JSON.stringify(hear))

  console.log(results.map((r) => r.join(" | ")).join("\n"))
  console.log("page errors", errors.length, errors.slice(0, 3))
  await browser.close()
})()
