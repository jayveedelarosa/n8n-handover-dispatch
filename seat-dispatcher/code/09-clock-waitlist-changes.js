// Takes the 'waitlist' pile from Check the Clock
return ($input.first().json.waitlist || []).map(j => ({ json: j }));