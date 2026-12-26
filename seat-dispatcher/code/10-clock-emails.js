// Takes the 'emails' pile from Check the Clock
return ($input.first().json.emails || []).map(j => ({ json: j }));