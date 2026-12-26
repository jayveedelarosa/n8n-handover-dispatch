// Takes the 'logs' pile from Check the Clock
return ($input.first().json.logs || []).map(j => ({ json: j }));