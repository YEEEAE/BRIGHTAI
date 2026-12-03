local root = app.params.root
local sprite = Sprite(768,512,ColorMode.RGB)
local names={"horizon","grounds","utilities","risk","chat","human","ledger","firewall"}
local function paint(name, layer, y)
  local input=app.open(root.."/assets/"..name..".png")
  local image=Image(input.cels[1].image)
  input:close()
  app.sprite=sprite
  layer.name=name
  local existing=layer:cel(1)
  if existing then sprite:deleteCel(existing) end
  sprite:newCel(layer,1,image,Point(0,y))
end
for i,name in ipairs(names) do
  paint(name,i==1 and sprite.layers[1] or sprite:newLayer(),0)
end
local group=sprite:newGroup()
group.name="Axonometric section (alternate view)"
for _,v in ipairs({{"bedrock",345},{"services",185},{"surface",0}}) do
  local layer=sprite:newLayer()
  layer.parent=group
  paint(v[1],layer,v[2])
end
group.isVisible=false
sprite:saveAs(root.."/universe.aseprite")
