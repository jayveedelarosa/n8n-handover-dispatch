// Takes the 'waitlist' pile from the Front Desk Brain
return ($input.first().json.waitlist || []).map(j => ({ json: j }));