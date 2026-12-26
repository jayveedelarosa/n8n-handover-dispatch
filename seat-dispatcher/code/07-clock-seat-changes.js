// Takes the 'seats' pile from Check the Clock
return ($input.first().json.seats || []).map(j => ({ json: j }));