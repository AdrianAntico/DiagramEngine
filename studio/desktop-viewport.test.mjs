import assert from "node:assert/strict";
import test from "node:test";
import {viewportAfterResize} from "../js/desktop-viewport.js";

const wide = {width:1000,height:640};
const narrow = {width:320,height:160};
const authored = Object.freeze({x:-0,y:12,zoom:1.25});

test("a smaller work surface keeps the authored view when a shape remains visible", () => {
  const shapes = [{x:36,y:32,width:160,height:58}];
  assert.strictEqual(viewportAfterResize(authored,authored,wide,narrow,shapes),authored);
});

test("resize brings a previously visible shape into view and restores the exact authored view when it fits", () => {
  const shapes = [{x:580,y:392,width:92,height:58}];
  const framed = viewportAfterResize(authored,authored,wide,narrow,shapes);
  assert.deepEqual(framed,{x:-622.5,y:-446.25,zoom:1.25});
  assert.strictEqual(viewportAfterResize(authored,framed,narrow,wide,shapes),authored);
  assert.ok(Object.is(authored.x,-0));
});

test("resize keeps the world center if that leaves a shape in view", () => {
  const shapes = [{x:475,y:275,width:50,height:30}];
  assert.deepEqual(viewportAfterResize(authored,authored,wide,narrow,shapes),{x:-340,y:-228,zoom:1.25});
});

test("a cropped shape without a usable center is framed at the same zoom", () => {
  const camera = {x:0,y:144,zoom:1};
  const shapes = [{x:50,y:0,width:160,height:64}];
  const framed = viewportAfterResize(camera,camera,wide,narrow,shapes);
  assert.deepEqual(framed,{x:30,y:48,zoom:1});
});

test("resize prefers a previously visible selected shape", () => {
  const shapes = [
    {id:"closer",x:390,y:305,width:50,height:30},
    {id:1,x:600,y:452,width:70,height:34}
  ];
  assert.deepEqual(viewportAfterResize(authored,authored,wide,narrow,shapes,[1]),{x:-633.75,y:-506.25,zoom:1.25});
});

test("an intentionally empty displayed view stays where it is when resized", () => {
  const away = {x:9000,y:9000,zoom:1};
  const shapes = [{x:100,y:200,width:132,height:58}];
  assert.strictEqual(viewportAfterResize(away,away,wide,narrow,shapes),away);
  assert.strictEqual(viewportAfterResize(authored,authored,wide,narrow,[]),authored);
});
