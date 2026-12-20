import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { createRouteProblemFromCircuitJson } from "@/lib/autorouter/circuit-json-to-route-problem"
import { createInputSrjGraphics } from "@/lib/autorouter/graphics-conversion"
import { loadProblemFromFile } from "@/lib/autorouter/problem-loader"
import type { RouteProblem } from "@/lib/autorouter/types"
import {
  createViewport,
  panViewport,
  pinchViewport,
  zoomViewportAt,
} from "@/lib/autorouter/viewport"

describe("autorouter utility guards", () => {
  test("createRouteProblemFromCircuitJson merges connection IDs when a port belongs to multiple source_traces", () => {
    const problem = createRouteProblemFromCircuitJson([
      {
        type: "pcb_board",
        center: { x: 0, y: 0 },
        width: 20,
        height: 20,
        num_layers: 2,
      },
      {
        type: "pcb_port",
        pcb_port_id: "pcb_p1",
        source_port_id: "sp_1",
        x: 0,
        y: 0,
        layers: ["top"],
      },
      {
        type: "pcb_port",
        pcb_port_id: "pcb_p2",
        source_port_id: "sp_2",
        x: 5,
        y: 0,
        layers: ["top"],
      },
      {
        type: "pcb_port",
        pcb_port_id: "pcb_p3",
        source_port_id: "sp_3",
        x: 0,
        y: 5,
        layers: ["top"],
      },
      {
        type: "pcb_smtpad",
        pcb_smtpad_id: "pad_1",
        pcb_port_id: "pcb_p1",
        shape: "rect",
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        layer: "top",
      },
      {
        type: "source_trace",
        source_trace_id: "st_1",
        connected_source_port_ids: ["sp_1", "sp_2"],
      },
      {
        type: "source_trace",
        source_trace_id: "st_2",
        connected_source_port_ids: ["sp_1", "sp_3"],
      },
    ])

    const pad1 = problem.obstacles[0]
    const connectedTo = Array.isArray(pad1.connectedTo) ? pad1.connectedTo : []
    assert.ok(connectedTo.includes("st_1"))
    assert.ok(connectedTo.includes("st_2"))
  })

  test("createRouteProblemFromCircuitJson preserves rect_ccw_rotation, oval plated holes, and filters non-finite bounds", () => {
    const problem = createRouteProblemFromCircuitJson([
      {
        type: "pcb_board",
        center: { x: 0, y: 0 },
        width: 20,
        height: 20,
        num_layers: 2,
        outline: [
          { x: -10, y: -10 },
          { x: Number.NaN, y: 10 },
          { x: 10, y: 10 },
        ],
      },
      {
        type: "pcb_plated_hole",
        pcb_plated_hole_id: "ph_rect",
        shape: "circular_hole_with_rect_pad",
        x: 1,
        y: 2,
        rect_pad_width: 2,
        rect_pad_height: 3,
        rect_ccw_rotation: 45,
      },
      {
        type: "pcb_plated_hole",
        pcb_plated_hole_id: "ph_oval",
        shape: "oval",
        x: 4,
        y: 5,
        outer_width: 2,
        outer_height: 4,
      },
    ])

    assert.ok(Number.isFinite(problem.bounds.minX))
    assert.ok(Number.isFinite(problem.bounds.maxX))
    assert.equal(problem.obstacles[0]?.ccwRotationDegrees, 45)
    assert.equal(problem.obstacles[1]?.type, "oval")
  })

  test("createInputSrjGraphics normalizes layer casing and does not alias out-of-range inner layers to bottom", () => {
    const problem: RouteProblem = {
      layerCount: 2,
      bounds: { minX: -5, minY: -5, maxX: 5, maxY: 5 },
      connections: [],
      minTraceWidth: 0.1,
      obstacles: [
        {
          center: { x: 0, y: 0 },
          width: 1,
          height: 1,
          layers: ["TOP", "Bottom"],
        },
        {
          center: { x: 2, y: 0 },
          width: 1,
          height: 1,
          layers: ["inner1"],
        },
      ],
    }

    const graphics = createInputSrjGraphics(problem)
    assert.equal(graphics.rects?.[0]?.layer, "z0,1")
    assert.equal(graphics.rects?.[1]?.layer, undefined)
  })

  test("viewport transforms ignore non-finite or non-positive zoom, pinch, and pan inputs", () => {
    const viewport = createViewport(
      { minX: -10, minY: -10, maxX: 10, maxY: 10 },
      800,
      600,
    )

    const zoomedZero = zoomViewportAt(viewport, 0, { x: 400, y: 300 })
    const zoomedNaN = zoomViewportAt(viewport, Number.NaN, { x: 400, y: 300 })
    const pinchedInf = pinchViewport(
      viewport,
      Number.POSITIVE_INFINITY,
      { x: 400, y: 300 },
      { x: 410, y: 310 },
    )
    const pannedNaN = panViewport(viewport, Number.NaN, 10)

    assert.equal(Number.isFinite(zoomedZero.scalePxPerMm), true)
    assert.equal(zoomedZero.scalePxPerMm, viewport.scalePxPerMm)
    assert.equal(Number.isFinite(zoomedNaN.scalePxPerMm), true)
    assert.equal(Number.isFinite(pinchedInf.scalePxPerMm), true)
    assert.equal(Number.isFinite(pannedNaN.mmToPx.e), true)
  })

  test("loadProblemFromFile rejects payloads with non-positive layerCount or missing numeric bounds", async () => {
    const invalidLayerFile = new File(
      [
        JSON.stringify({
          layerCount: 0,
          bounds: { minX: 0, maxX: 10, minY: 0, maxY: 10 },
          obstacles: [],
          connections: [],
        }),
      ],
      "bad-layers.json",
    )
    await assert.rejects(() => loadProblemFromFile(invalidLayerFile))

    const invalidBoundsFile = new File(
      [
        JSON.stringify({
          layerCount: 2,
          bounds: {},
          obstacles: [],
          connections: [],
        }),
      ],
      "bad-bounds.json",
    )
    await assert.rejects(() => loadProblemFromFile(invalidBoundsFile))
  })
})
