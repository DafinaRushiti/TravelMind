// Desired outcomes for saved-day planning. Provider fixtures must not be mistaken
// for successful live interpretation of these messages.
module.exports = [
 {id:'repeated-category-clarification',responsive:true,message:'i want to add a new place for day 1',targetDay:1,initialDay:3,singleSight:true,sights:1,clarify:true,replies:['sight'],expectedRoles:['sight'],regressionId:'CHAT-01'},
 { id:'unclear-stop',responsive:true,message:'Can we add a stop?',singleCoffee:true,sights:0,targetDay:2,coffeeTime:'08:00',clarify:true },
 { id:'partial-places',responsive:true,message:'Add three cafes to the second day',singleCoffee:true,sights:0,targetDay:2,partial:true },

  { id: 'single-cafe-ordinal', responsive: true, message: 'hey i want for the second day to add a new caffe at 8 o clock', singleCoffee: true, initialDay: 1, targetDay: 2, coffeeTime: '08:00', sights: 0, delegate: 'u should do it for me' },
  { id: 'active-journey-mixed-additions', message: 'Please prepare a proposal for this day: add one cafe, two sights, breakfast and dinner. Choose verified places and suitable times. Keep every existing stop. I want to review before saving.', existing: true, activeJourney: true, responsive: true },
  { id: 'active-journey-two-days', message: 'can you addd more places on day 2 and day 3 please you pick what you think is best: 2 food places 1 coffe and 2 sights on each day, keep existing stops', existing: true, activeJourney: true, requestedDays: [2, 3], responsive: true },
  { id: 'active-journey-approval', message: 'Add one cafe, two sights, breakfast and dinner to day 2 and day 3, keep existing stops.', existing: true, activeJourney: true, requestedDays: [2, 3], followUp: 'yes please add them' },
  { id: 'active-journey-discard', message: 'Breakfast, dinner, coffee and two sights please for this day.', existing: true, activeJourney: true, cancel: true },
  { id: 'active-journey-retry', message: 'Plan this day with one cafe, two sights, breakfast and dinner.', existing: true, activeJourney: true, providerFailure: true },
  { id: 'original-typos', message: 'i want to vist 1 caffes and 2 spots today and 2 for food 1 to eat dinner and 1 for breakfast', responsive: true },
  { id: 'plain-request', message: 'I would like one cafe, two sights, breakfast and dinner for this day.', responsive: true },
  { id: 'words-and-punctuation', message: 'Breakfast, a coffee break, two sightseeing stops, then dinner please.' },
  { id: 'explicit-addition', message: 'Add a cafe, two sights, breakfast and dinner to this day.' },
  { id: 'coffee-time', message: 'One cafe at 3 pm, two sights, breakfast and dinner please.', coffeeTime: '15:00' },
  { id: 'dinner-time', message: 'Breakfast at 08:00, two sights, coffee at noon and dinner at 19:30.', dinnerTime: '19:30' },
  { id: 'different-day', message: 'For the selected first day, choose one cafe, two sights, breakfast and dinner.', targetDay: 1 },
  { id: 'larger-count', message: 'I want breakfast and dinner, one cafe and four sights today.', sights: 4 },
  { id: 'smaller-count', message: 'Just breakfast, dinner, one cafe and one sight today please.', sights: 1 },
  { id: 'existing-stop', message: 'Keep the stop already here and add breakfast, dinner, a cafe and two sights.', existing: true },
  { id: 'confirm-reference', message: 'One cafe, two sights, breakfast and dinner today please.', followUp: 'sure do it' },
  { id: 'add-reference', message: 'One cafe, two sights, breakfast and dinner today please.', followUp: 'add those then' },
  { id: 'cancel-reference', message: 'One cafe, two sights, breakfast and dinner today please.', cancel: true },
  { id: 'provider-retry', message: 'Plan this day with one cafe, two sights, breakfast and dinner.', providerFailure: true },
]
