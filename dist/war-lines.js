// Everything anybody says on the radio: id, who, words. tools/vo reads this
// list too, so a line has one text, one take and one place.
export const cast={
  lamp:{name:'Maud Lind',call:'Lamp',role:'Keeper of the light, now the radio'},
  wick:{name:'Tove Aspen',call:'Wick',role:'Pilot, 22'},
  ferry:{name:'Bram Okoro',call:'Ferry',role:'Pilot, 51'},
  tinder:{name:'Sunniva Rask',call:'Tinder',role:'Pilot, 36'},
  moth:{name:'Cato Vey',call:'Moth',role:'Pilot, 29'},
  them:{name:'Concord',call:'Concord',role:'Open channel'}
};
// A pilot doesn't talk to themselves: who sits in the jet is answered for by "or".
export const lines={
  'mail.1':{who:'ferry',text:'Morning. Stay behind me and do what I do. I flew the mail up this fjord for twenty six years and I only hit it once.',or:['lamp','Morning. Follow the fjord north and keep off the walls. Bram hit one of them once, and he still brings it up.']},
  'mail.2':{who:'ferry',text:'Good. Now push it. The mail was never on time by being careful.',or:['lamp','Good. Now push it. Nobody is paying you to be careful.']},
  'mail.3':{who:'lamp',text:'Somebody has hung mines over the harbour. Shoot them down before the morning boat comes in.'},
  'mail.4':{who:'ferry',text:'That was the last of them. I can see water again.',or:['lamp','That was the last of them. The boat can come in.']},
  'mail.5':{who:'lamp',text:'Two jets, from the west. They are not ours. I am afraid that answers the question.'},
  'mail.6':{who:'lamp',text:'One down. The other one is still deciding.'},
  'mail.7':{who:'lamp',text:'Both down. Come home. I will put the kettle on, and then I will ring everybody I know.'},
  'door.1':{who:'lamp',text:'Their radar sees everything that flies above the river banks. So do not fly above the river banks.'},
  'door.2':{who:'lamp',text:'They saw that. Get lower.'},
  'door.3':{who:'lamp',text:'You are through. The dish is on the headland, straight ahead. Up, over, and let go.'},
  'door.4':{who:'tinder',text:'That was a good bang.',or:['lamp','I heard that one without the radio.']},
  'door.5':{who:'lamp',text:'The coast has gone dark for them. Jets behind you. You do not have to win, you only have to leave.'},
  'door.6':{who:'lamp',text:'Clear. Somebody over there is getting shouted at tonight.'},
  'boats.1':{who:'lamp',text:'Three ferries, eleven hundred people, one cat that I know of. Nine knots. Please be quick for them.'},
  'boats.2':{who:'lamp',text:'Fast boats from the south. They are after the ferries, not after you.'},
  'boats.3':{who:'lamp',text:'Torpedo planes, right down on the water. Get them before they drop.'},
  'boats.4':{who:'lamp',text:'Torpedo in the water. You can shoot it if you are quick.'},
  'boats.5':{who:'lamp',text:'Oh. We have lost one. Look after the other two.'},
  'boats.6':{who:'lamp',text:'Last ones. Planes from the west, boats from the south. Choose quickly.'},
  'boats.7':{who:'lamp',text:'All three are inside the light. The cat is fine. I asked.'},
  'boats.8':{who:'lamp',text:'The ferries that are left are inside the light. Those people are alive because of you. Hold on to that.'},
  'any.hurt':{who:'lamp',text:'You are trailing smoke, love. Mind yourself.'},
  'any.low':{who:'lamp',text:'That is nearly all the jet there is. Break off and breathe.'},
  'any.miss':{who:'lamp',text:'There is a missile on you. Break hard!'}
};
