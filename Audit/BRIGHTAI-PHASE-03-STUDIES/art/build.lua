local root=app.params.root
local source=app.open(root.."/baseline/universe.aseprite")
local function input(name)
  local opened=app.open(root.."/art/"..name..".png")
  local image=Image(opened.cels[1].image)
  opened:close()
  return image
end
for _, name in ipairs({"Wadi path stone and drainage","Five architectural equipment signatures","Underground relays and copper junction"}) do
  local image=input(name)
  app.sprite=source
  local layer=source:newLayer()
  layer.name=name
  source:newCel(layer,1,image,Point(0,0))
end
source:saveAs(root.."/art/district-enhancement.aseprite")
source:close()
local relay=Sprite(16,12,ColorMode.RGB)
local housing=relay.layers[1]
housing.name="Relay housing and indicator"
for i=1,4 do
  local image=input("relay-"..i)
  app.sprite=relay
  if i>1 then relay:newEmptyFrame(i) end
  local existing=housing:cel(i)
  if existing then relay:deleteCel(existing) end
  relay:newCel(housing,i,image,Point(0,0))
  relay.frames[i].duration=0.15
end
local tag=relay:newTag(relay.frames[1],relay.frames[4])
tag.name="signal"
relay:saveAs(root.."/art/relay.aseprite")
